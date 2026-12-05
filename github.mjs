import { Buffer } from 'node:buffer';
import { fetchGitHub } from './https.mjs';

const API = 'https://api.github.com';
const MAX_BYTES = 1024 * 1024; // Contents API returns inline Base64 for files up to 1 MiB.
const MAX_BASE64_LENGTH = Math.ceil(MAX_BYTES / 3) * 4;
const TIMEOUT_MS = 20_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/;
const COUNTERS = ['requests', 'missingUsage', 'inputTokens', 'outputTokens', 'totalTokens',
  'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'];
const CONTEXT_SOURCE = 'dsh-context/overview-days';
const SNAPSHOT_KEYS = ['schema', 'deviceId', 'deviceLabel', 'date', 'updatedAt'];
const MESSAGES = {
  INVALID_CONFIG: 'Invalid GitHub sync configuration.',
  INVALID_SNAPSHOT: 'Invalid daily usage snapshot.',
  SNAPSHOT_TOO_LARGE: 'Daily usage snapshot exceeds the GitHub sync size limit.',
  CANCELLED: 'GitHub sync was cancelled.',
  NETWORK: 'Could not complete the request to GitHub.',
  REDIRECT: 'GitHub redirected the request. Check the configured repository name.',
  BAD_RESPONSE: 'GitHub returned an unexpected response.',
  NOT_PRIVATE_PERSONAL: 'GitHub sync requires a private repository owned by a personal account.',
  REPO_UNAVAILABLE: 'GitHub could not find or access the configured repository.',
  CONTENTS_UNAVAILABLE: 'GitHub could not access the configured branch or contents.',
  AUTHENTICATION: 'GitHub did not accept the configured credential.',
  PERMISSION: 'GitHub denied access. Check the credential and branch permissions.',
  RATE_LIMIT: 'GitHub rate limited the request.',
  UPSTREAM: 'GitHub is temporarily unavailable.',
  CONFLICT: 'GitHub contents changed during sync. Retry with a fresh read.',
  SNAPSHOT_CONFLICT: 'Two different snapshots have the same update time. The existing file was kept.',
  SNAPSHOT_REGRESSION: 'The local cumulative counters would reduce recorded usage. The existing file was kept.',
  UNSAFE_REMOTE: 'The existing GitHub file is not a valid snapshot for this device and date.',
  VALIDATION_FAILED: 'GitHub rejected the contents update. Check the branch and repository rules.',
  HTTP_ERROR: 'GitHub rejected the request.',
};

class GitHubUploadError extends Error {
  constructor(code, { status, retryable = false, retryAfterMs } = {}) {
    super(MESSAGES[code]);
    this.name = 'GitHubUploadError';
    this.code = code;
    this.retryable = retryable;
    if (status !== undefined) this.status = status;
    if (retryAfterMs !== undefined) this.retryAfterMs = retryAfterMs;
  }
}

const failure = (code, options) => new GitHubUploadError(code, options);

function validBranch(branch) {
  // A short Git branch name, not a SHA or a fully-qualified ref.
  return typeof branch === 'string' && branch.length > 0 && branch.length <= 255
    && branch !== '@' && branch !== 'HEAD' && !branch.startsWith('-') && !branch.startsWith('refs/')
    && !/^[0-9a-f]{40}$/i.test(branch) && !branch.endsWith('.') && !branch.includes('..')
    && !branch.includes('@{') && !/[\u0000-\u0020\u007f\ud800-\udfff~^:?*\[\\]/u.test(branch)
    && branch.split('/').every(part => part && !part.startsWith('.') && !part.endsWith('.lock'));
}

function timestampKey(stamp) {
  const match = typeof stamp === 'string' && TIMESTAMP.exec(stamp);
  if (!match || match[0] !== stamp) return null;
  const base = new Date(`${match[1]}.000Z`);
  if (!Number.isFinite(+base) || base.toISOString() !== `${match[1]}.000Z`) return null;
  return `${match[1]}.${(match[2] ?? '').padEnd(9, '0')}Z`;
}

function exactKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function nonemptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

const isCount = value => Number.isSafeInteger(value) && value >= 0;

function canonicalModels(models, errorCode) {
  if (!Array.isArray(models)) throw failure(errorCode);
  const normalized = [];
  const modelKeys = new Set();
  for (const entry of models) {
    if (!exactKeys(entry, ['provider', 'model', ...COUNTERS])
        || !nonemptyString(entry.provider) || !nonemptyString(entry.model)) throw failure(errorCode);
    const key = JSON.stringify([entry.provider, entry.model]);
    if (modelKeys.has(key)) throw failure(errorCode);
    modelKeys.add(key);
    const row = { provider: entry.provider, model: entry.model };
    for (const counter of COUNTERS) {
      const value = entry[counter];
      if (!isCount(value)) throw failure(errorCode);
      row[counter] = value;
    }
    if (row.missingUsage > row.requests) throw failure(errorCode);
    normalized.push(row);
  }
  const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  normalized.sort((a, b) => compare(a.provider, b.provider) || compare(a.model, b.model));
  return normalized;
}

function canonicalSnapshot(snapshot, errorCode) {
  const schema = snapshot?.schema;
  const fields = schema === 1 ? ['models'] : schema === 2 ? ['source', 'totalTokens', 'sessions'] : null;
  if (!fields || !exactKeys(snapshot, [...SNAPSHOT_KEYS, ...fields])) throw failure(errorCode);

  const { deviceId, deviceLabel, date, updatedAt } = snapshot;
  const updatedKey = timestampKey(updatedAt);
  if (typeof deviceId !== 'string' || deviceId.length !== 36 || !UUID.test(deviceId)
      || !nonemptyString(deviceLabel) || typeof date !== 'string' || date.length !== 10
      || !DATE.test(date) || !timestampKey(`${date}T00:00:00Z`) || !updatedKey) throw failure(errorCode);

  const identity = { deviceId, deviceLabel, date, updatedAt };
  let content;
  if (schema === 1) {
    content = { schema, ...identity, models: canonicalModels(snapshot.models, errorCode) };
  } else {
    const { source, totalTokens, sessions } = snapshot;
    if (source !== CONTEXT_SOURCE || !isCount(totalTokens) || !isCount(sessions)) throw failure(errorCode);
    content = { schema, source, ...identity, totalTokens, sessions };
  }
  // An ISO instant may have more than one spelling; they compare equal for deduplication.
  const equivalent = JSON.stringify({ ...content, updatedAt: updatedKey });
  return { content, equivalent, updatedKey };
}

function retryHint(headers) {
  const now = Date.now();
  const retry = headers?.get('retry-after');
  const exhausted = headers?.get('x-ratelimit-remaining') === '0';
  const reset = exhausted ? headers?.get('x-ratelimit-reset') : null;
  const dates = [];
  if (retry) dates.push(/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - now);
  if (reset && /^\d+$/.test(reset)) dates.push(Number(reset) * 1000 - now);
  const valid = dates.filter(Number.isSafeInteger);
  return { exhausted, retryAfterMs: valid.length ? Math.max(0, ...valid) : undefined };
}

async function httpFailure(response, action, hint) {
  const { status } = response;
  const { exhausted, retryAfterMs } = hint;
  if (status === 401) return failure('AUTHENTICATION', { status });
  let limited = status === 429 || status === 403 && (exhausted || retryAfterMs !== undefined);
  if (status === 403 && !limited) {
    // Secondary limit responses need not send rate-limit headers. Use only a boolean from
    // the body; API messages may contain private metadata and must never leave this module.
    try {
      const message = (await response.json())?.message;
      limited = typeof message === 'string'
        && /\b(?:api rate limit exceeded|secondary rate limit|abuse detection)\b/i.test(message);
    } catch { /* An unreadable 403 body is still a 403. */ }
  }
  if (limited) return failure('RATE_LIMIT', { status, retryable: true, retryAfterMs: retryAfterMs ?? 60_000 });
  if (status === 403) return failure('PERMISSION', { status });
  if (status === 404) return failure(action === 'repo' ? 'REPO_UNAVAILABLE' : 'CONTENTS_UNAVAILABLE', { status });
  if (status === 409 && action === 'write') return failure('CONFLICT', { status, retryable: true, retryAfterMs });
  if (status === 408 || status >= 500) return failure('UPSTREAM', { status, retryable: true, retryAfterMs });
  if (status === 422) return failure('VALIDATION_FAILED', { status });
  return failure('HTTP_ERROR', { status });
}

function decodeRemote(file, path, snapshot) {
  if (file?.type !== 'file' || file.path !== path || typeof file.sha !== 'string'
      || file.sha.length !== 40 || !/^[0-9a-f]{40}$/.test(file.sha)
      || file.encoding !== 'base64' || typeof file.content !== 'string'
      || file.content.length > MAX_BASE64_LENGTH * 2) throw failure('UNSAFE_REMOTE');
  const encoded = file.content.replace(/[\r\n]/g, '');
  if (encoded.length > MAX_BASE64_LENGTH) throw failure('UNSAFE_REMOTE');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > MAX_BYTES || bytes.toString('base64') !== encoded) throw failure('UNSAFE_REMOTE');
  let decoded;
  try { decoded = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw failure('UNSAFE_REMOTE'); }
  const remote = canonicalSnapshot(decoded, 'UNSAFE_REMOTE');
  if (remote.content.schema !== snapshot.content.schema || remote.content.deviceId !== snapshot.content.deviceId
      || remote.content.date !== snapshot.content.date) {
    throw failure('UNSAFE_REMOTE');
  }
  return { ...remote, sha: file.sha };
}

function outcome(incoming, remote) {
  if (!remote) return null;
  if (incoming.equivalent === remote.equivalent) return 'unchanged';
  if (incoming.updatedKey < remote.updatedKey) return 'superseded';
  if (incoming.updatedKey === remote.updatedKey) throw failure('SNAPSHOT_CONFLICT');
  // v2 is a query result, not a cumulative checkpoint. A fresh observation can
  // have lower totals, e.g. if the source drops or reclassifies sessions.
  if (incoming.content.schema === 2) return null;
  const key = row => JSON.stringify([row.provider, row.model]);
  const incomingByModel = new Map(incoming.content.models.map(row => [key(row), row]));
  // Monotonic counters catch a rolled-back or partial local checkpoint even when
  // it has been assigned a newer timestamp. Renames don't affect these counters.
  for (const previous of remote.content.models) {
    const next = incomingByModel.get(key(previous));
    if (!next || COUNTERS.some(field => next[field] < previous[field])) throw failure('SNAPSHOT_REGRESSION');
  }
  return null;
}

/**
 * Upload one daily aggregate to a dedicated private personal GitHub repo.
 *
 * A file advances by updatedAt, using the SHA just read as GitHub's write precondition.
 * An older snapshot, or the same snapshot after a lost response, returns without writing.
 * Equal-time different snapshots and invalid existing files are never overwritten. A
 * concurrent write receives a retryable conflict, not an unconditional overwrite; retry
 * with the same snapshot or a freshly collected one. Keep one writer/device ID and don't
 * assign fresh timestamps to cached stale snapshots. No retries or sleeps are scheduled here.
 * v1 model counters are monotonic; v2 Context Insights totals can decline in a fresh
 * observation. Different schema versions cannot overwrite one another at the same path.
 *
 * Repository checks are fresh on every upload. GitHub cannot condition a contents write on
 * visibility, so do not transfer, rename, or change the visibility of the repo during sync.
 *
 * The optional branch defaults to the repository's default branch. The returned function
 * accepts (snapshot, {signal}?), returns {status: 'uploaded'|'unchanged'|'superseded'}, or
 * throws a sanitized error with code, retryable, and optional HTTP status and retryAfterMs.
 * No API body or cause is exposed.
 */
export function createGitHubUploader(config = {}) {
  return createGitHubSyncClient(config).upload;
}

export function createGitHubSyncClient(config = {}) {
  if (!config || typeof config !== 'object') throw failure('INVALID_CONFIG');
  const { owner, repo, token, branch, fetchImpl = fetchGitHub, requireDefaultBranch = false } = config;
  if (typeof owner !== 'string' || !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(owner)
      || /\s/.test(owner) || typeof repo !== 'string' || !/^[a-z\d._-]{1,100}$/i.test(repo)
      || /\s/.test(repo) || repo === '.' || repo === '..' || typeof token !== 'string'
      || !/^[\x21-\x7e]+$/.test(token) || /\s/.test(token) || typeof fetchImpl !== 'function'
      || (branch !== undefined && !validBranch(branch))) throw failure('INVALID_CONFIG');

  const repoUrl = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  async function request(url, action, signal, payload) {
    if (signal?.aborted) throw failure('CANCELLED');
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, TIMEOUT_MS);
    let response;
    try {
      response = await fetchImpl(url, {
        method: action === 'write' ? 'PUT' : 'GET',
        redirect: 'manual', // See and reject 3xx; never forward the credential or payload.
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(payload ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      if (signal?.aborted) throw failure('CANCELLED');
      const status = response?.status;
      if (!Number.isSafeInteger(status) || status < 0 || status > 599) throw failure('BAD_RESPONSE');
      if (response.redirected || response.type === 'opaqueredirect' || status >= 300 && status < 400) {
        throw failure('REDIRECT');
      }

      if (action === 'write' && (status === 200 || status === 201)) return { status };
      if (action !== 'write' && status === 200) {
        try { return { status, data: await response.json() }; }
        catch (err) {
          if (err instanceof SyntaxError) throw failure('BAD_RESPONSE', { status });
          throw err;
        }
      }
      if (action === 'read' && status === 404) return { status };
      const hint = retryHint(response.headers);
      if (action === 'write' && status === 422 && hint.retryAfterMs === undefined && !hint.exhausted) {
        return { status };
      }
      if (action === 'write' && status === 422) {
        throw failure('RATE_LIMIT', { status, retryable: true, retryAfterMs: hint.retryAfterMs ?? 60_000 });
      }
      throw await httpFailure(response, action, hint);
    } catch (err) {
      if (signal?.aborted) throw failure('CANCELLED');
      if (err instanceof GitHubUploadError) throw err;
      // fetch errors can embed request/response data. Never keep or rethrow the cause.
      throw failure('NETWORK', { retryable: true });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      try { if (!response?.bodyUsed) response?.body?.cancel()?.catch(() => {}); }
      catch { /* Releasing the response must not mask an outcome. */ }
    }
  }

  async function checkRepository({ signal } = {}) {
    const { data: metadata } = await request(repoUrl, 'repo', signal);
    if (metadata?.private !== true || metadata.visibility !== 'private' || metadata.owner?.type !== 'User'
        || typeof metadata.owner.login !== 'string' || metadata.owner.login.toLowerCase() !== owner.toLowerCase()
        || typeof metadata.name !== 'string' || metadata.name.toLowerCase() !== repo.toLowerCase()) {
      throw failure('NOT_PRIVATE_PERSONAL');
    }
    const targetBranch = branch ?? metadata.default_branch;
    if (!validBranch(targetBranch)) throw failure('BAD_RESPONSE');
    if (requireDefaultBranch && targetBranch !== metadata.default_branch) throw failure('WRONG_BRANCH');
    return { branch: targetBranch };
  }

  async function upload(snapshot, { signal } = {}) {
    if (signal?.aborted) throw failure('CANCELLED');
    const incoming = canonicalSnapshot(snapshot, 'INVALID_SNAPSHOT');
    const { deviceId, date } = incoming.content;
    const bytes = Buffer.from(`${JSON.stringify(incoming.content)}\n`, 'utf8');
    if (bytes.length > MAX_BYTES) throw failure('SNAPSHOT_TOO_LARGE');
    const { branch: targetBranch } = await checkRepository({ signal });

    const path = `usage/${deviceId}/${date}.json`; // Both variable segments were strictly validated.
    const writeUrl = `${repoUrl}/contents/${path}`;
    const readUrl = `${writeUrl}?ref=${encodeURIComponent(`refs/heads/${targetBranch}`)}`;
    const readRemote = async () => {
      const result = await request(readUrl, 'read', signal);
      return result.status === 404 ? null : decodeRemote(result.data, path, incoming);
    };
    const remote = await readRemote();
    const existing = outcome(incoming, remote);
    if (existing) return { status: existing };

    const { status } = await request(writeUrl, 'write', signal, {
      message: 'Sync daily token usage',
      content: bytes.toString('base64'),
      branch: targetBranch,
      ...(remote ? { sha: remote.sha } : {}),
    });
    if (status !== 422) return { status: 'uploaded' };

    // GitHub may emit 422 instead of 409 when a file appears between GET and a create.
    // Re-read to distinguish that race from a permanent validation failure; never retry a PUT here.
    const latest = await readRemote();
    const resolved = outcome(incoming, latest);
    if (resolved) return { status: resolved };
    if (latest?.sha !== remote?.sha) throw failure('CONFLICT', { status, retryable: true });
    throw failure('VALIDATION_FAILED', { status });
  }
  return { upload, checkRepository };
}

/**
 * One-touch deployment client: create a private repository, commit the starter
 * files, and optionally dispatch the dashboard workflow. The same credential
 * that authorizes uploads drives deployment.
 */
export function createGitHubDeployClient(config = {}) {
  if (!config || typeof config !== 'object') throw failure('INVALID_CONFIG');
  const { owner, repo, token, fetchImpl = fetchGitHub } = config;
  if (typeof owner !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner)
      || typeof repo !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(repo) || repo === '.' || repo === '..'
      || typeof token !== 'string' || !/^[\x21-\x7e]+$/.test(token) || /\s/.test(token)
      || typeof fetchImpl !== 'function') throw failure('INVALID_CONFIG');
  const repoUrl = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  async function request(url, { method = 'GET', signal, payload, allowNotFound = false } = {}) {
    if (signal?.aborted) throw failure('CANCELLED');
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, TIMEOUT_MS);
    let response;
    try {
      response = await fetchImpl(url, {
        method,
        redirect: 'manual',
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(payload ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      if (signal?.aborted) throw failure('CANCELLED');
      const status = response?.status;
      if (!Number.isSafeInteger(status) || status < 0 || status > 599) throw failure('BAD_RESPONSE');
      if (response.redirected || status >= 300 && status < 400) throw failure('REDIRECT');
      if (status === 200 || status === 201) {
        try { return await response.json(); }
        catch { throw failure('BAD_RESPONSE', { status }); }
      }
      if (status === 404 && allowNotFound) return null;
      if (status === 401) throw failure('AUTHENTICATION', { status });
      if (status === 403) throw failure('PERMISSION', { status });
      if (status === 409) throw failure('CONFLICT', { status, retryable: true });
      if (status === 422) throw failure('VALIDATION_FAILED', { status });
      if (status === 429) throw failure('RATE_LIMIT', { status, retryable: true, retryAfterMs: 60_000 });
      if (status >= 500) throw failure('UPSTREAM', { status, retryable: true });
      throw failure('HTTP_ERROR', { status });
    } catch (error) {
      if (signal?.aborted) throw failure('CANCELLED');
      if (error instanceof GitHubUploadError) throw error;
      throw failure('NETWORK', { retryable: true });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      try { if (!response?.bodyUsed) response?.body?.cancel?.()?.catch(() => {}); }
      catch { /* Releasing the response must not mask an outcome. */ }
    }
  }

  async function getRepo({ signal } = {}) {
    return request(repoUrl, { signal, allowNotFound: true });
  }

  async function createRepository({ name = repo, description = 'Private usage dashboard', signal } = {}) {
    return request(`${API}/user/repos`, {
      method: 'POST', signal, payload: { name, description, private: true, auto_init: true },
    });
  }

  async function getBranch({ branch = 'main', signal } = {}) {
    const data = await request(`${repoUrl}/git/ref/heads/${encodeURIComponent(branch)}`, { signal, allowNotFound: true });
    return data?.object?.sha ?? null;
  }

  async function putFile({ path, content, message, branch = 'main', sha, signal } = {}) {
    const encoded = path.split('/').map(part => encodeURIComponent(part)).join('/');
    let parent = sha;
    if (parent === undefined) {
      const existing = await request(`${repoUrl}/contents/${encoded}?ref=${encodeURIComponent(branch)}`,
        { signal, allowNotFound: true });
      if (existing?.type === 'file' && typeof existing.sha === 'string') parent = existing.sha;
    }
    return request(`${repoUrl}/contents/${encoded}`, {
      method: 'PUT', signal, payload: {
        message, branch, content: Buffer.from(content, 'utf8').toString('base64'), ...(parent ? { sha: parent } : {}),
      },
    });
  }

  async function triggerWorkflow({ workflow = 'dashboard.yml', branch = 'main', signal } = {}) {
    return request(`${repoUrl}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, {
      method: 'POST', signal, payload: { ref: branch },
    });
  }

  return { getRepo, createRepository, getBranch, putFile, triggerWorkflow };
}
