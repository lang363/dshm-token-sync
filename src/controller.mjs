import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readJson, writeJson } from './storage.mjs';
import { createGitHub } from './github.mjs';
import { account as fetchAccount, begin, isOAuthToken, poll } from './oauth.mjs';
import { readLedger, SOURCE as LEDGER_SOURCE } from './cost-ledger.mjs';
import { template, templateZip } from './template.mjs';

export const PAT_REF = 'DSHM_TOKEN_SYNC_PAT';
export const OAUTH_REF = 'DSHM_TOKEN_SYNC_OAUTH';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LABEL = /^[\p{L}\p{N} ._()（）-]{1,32}$/u;
const NAME = /^([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\/([A-Za-z0-9._-]{1,100})$/;
const STAMP = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/;

const ERROR = {
  INVALID: 'INVALID', BUSY: 'BUSY', NO_PAIR: 'NO_PAIR', NO_CREDENTIAL: 'NO_CREDENTIAL',
  LOCKED: 'LOCKED', NOT_PRIVATE: 'NOT_PRIVATE', AUTHENTICATION: 'AUTHENTICATION',
  PERMISSION: 'PERMISSION', NOT_FOUND: 'NOT_FOUND', RATE_LIMIT: 'RATE_LIMIT',
  NETWORK: 'NETWORK', STORAGE: 'STORAGE', OAUTH_EXPIRED: 'OAUTH_EXPIRED',
  OAUTH_DENIED: 'OAUTH_DENIED', LEDGER: 'LEDGER', TEMPLATE: 'TEMPLATE',
};

const code = value => Object.assign(new Error(value), { code: value });
export const normalize = value => {
  if (typeof value !== 'string' || value.length > 140) return null;
  const match = NAME.exec(value);
  if (!match || match[0] !== value || match[1].length > 39 || ['.', '..'].includes(match[2])
      || /\.git$/i.test(match[2])) return null;
  return value.toLowerCase();
};
const validLabel = value => typeof value === 'string' && LABEL.test(value)
  && !/^(?:github_pat_|gh[pousr]_|sk-)/i.test(value);
const isPat = value => typeof value === 'string' && /^github_pat_[A-Za-z0-9_]{20,245}$/.test(value);
const fingerprint = row => JSON.stringify([row.totalTokens, row.sessions]);

export function mapError(error) {
  if (error?.code === 'REPO_UNAVAILABLE') return ERROR.NOT_FOUND;
  if (error?.code === 'EXPIRED') return ERROR.OAUTH_EXPIRED;
  if (error?.code === 'DENIED') return ERROR.OAUTH_DENIED;
  if (error?.code === 'LEDGER') return ERROR.LEDGER;
  if (error?.code === 'TEMPLATE_INVALID') return ERROR.TEMPLATE;
  if (['HTTP', 'BAD_RESPONSE', 'RESPONSE_TOO_LARGE', 'NETWORK', 'UPSTREAM', 'REDIRECT', 'CANCELLED'].includes(error?.code)) return ERROR.NETWORK;
  if (error?.code === 'VALIDATION' || error?.code === 'PERMISSION' || error?.code === 'AUTHENTICATION') return error.code;
  if (error?.code === 'INVALID_CONFIG' || error?.code === 'INVALID_CLIENT' || error?.code === 'BAD_BRANCH') return ERROR.STORAGE;
  if (Object.values(ERROR).includes(error?.code)) return error.code;
  if (error?.name === 'AbortError') return ERROR.NETWORK;
  return ERROR.STORAGE;
}

export function createController({ folder, connection, credentials, fetchImpl,
  auth = { begin, poll, account: fetchAccount }, source = { read: readLedger },
  intervalMs = 5 * 60_000, now = Date.now, auto = true }) {
  const stateFile = join(folder, 'state.json');
  const ledgerFile = join(folder, '..', '..', 'storages', 'cost-meter', 'ledger.json');
  const lifetime = new AbortController();
  let state, loaded, timer, running, cycle, acting, oauth = null, account = null;
  let phase = 'setup', detail = null, checkedAt = null, lastRun = null, devices = [], devicesAt = 0;
  const stamp = () => new Date(now()).toISOString();

  async function load() {
    if (loaded) return state;
    const raw = await readJson(stateFile);
    if (raw !== undefined) {
      if (raw?.version !== 1 || !normalize(raw.repository) || typeof raw.enabled !== 'boolean'
          || !UUID.test(raw.deviceId ?? '') || !validLabel(raw.deviceLabel)
          || !raw.sent || typeof raw.sent !== 'object' || Array.isArray(raw.sent)) throw code(ERROR.STORAGE);
      state = { ...raw, repository: normalize(raw.repository) };
    }
    loaded = true;
    phase = state ? (state.enabled ? 'checking' : 'paused') : 'setup';
    if (state?.enabled && auto) kick();
    return state;
  }

  async function save(next) {
    await writeJson(stateFile, next);
    state = next;
  }

  async function token() {
    for (const ref of [OAUTH_REF, PAT_REF]) {
      const hit = await credentials.resolve(ref).catch(() => undefined);
      if (hit?.source === 'file' && typeof hit.value === 'string' && hit.value.length > 10) {
        if (ref === OAUTH_REF ? isOAuthToken(hit.value) : isPat(hit.value)) return { value: hit.value, ref };
      }
    }
    return undefined;
  }

  function client(repository, value) {
    const [owner, repo] = repository.split('/');
    return createGitHub({ owner, repo, token: value, fetch: fetchImpl });
  }

  function plan() {
    clearTimeout(timer);
    if (auto && state?.enabled && !lifetime.signal.aborted) {
      timer = setTimeout(kick, intervalMs);
      timer.unref?.();
    }
  }

  async function run(signal) {
    phase = 'checking'; detail = null; lastRun = null;
    if (!state?.enabled) { phase = 'paused'; return; }
    const hit = await token();
    if (!hit) { phase = 'waiting-credential'; return; }
    signal.throwIfAborted();
    let rows;
    try { rows = await source.read(ledgerFile); }
    catch (error) { detail = ERROR.LEDGER; phase = 'ledger-unavailable'; return; }
    if (rows.length === 0 || rows.length > 5000) { phase = 'no-data'; return; }
    const gh = client(state.repository, hit.value);
    const sent = { ...state.sent };
    let uploaded = 0, conflicts = 0;
    const pendingRows = rows.filter(row => sent[row.date] !== fingerprint(row));
    let unchanged = rows.length - pendingRows.length;
    if (pendingRows.length > 1) pendingRows.unshift(pendingRows.pop());
    for (const row of pendingRows.slice(0, 12)) {
      signal.throwIfAborted();
      const path = `usage/${state.deviceId}/${row.date}.json`;
      const document = JSON.stringify({
        schema: 2, source: 'dsh-context/overview-days', deviceId: state.deviceId,
        deviceLabel: state.deviceLabel, date: row.date, updatedAt: stamp(),
        totalTokens: row.totalTokens, sessions: row.sessions,
        ...(Array.isArray(row.models) && row.models.length > 0 ? { models: row.models } : {}),
      });
      const existing = await gh.read({ path, signal }).catch(error => {
        if (mapError(error) === ERROR.NOT_FOUND) return null;
        throw error;
      });
      if (existing?.type === 'file') {
        const previous = Buffer.from(existing.content.replace(/\s/g, ''), 'base64').toString('utf8');
        let parsed;
        try { parsed = JSON.parse(previous); } catch { parsed = null; }
        if (parsed?.totalTokens === row.totalTokens && parsed?.sessions === row.sessions) {
          sent[row.date] = fingerprint(row); unchanged++; continue;
        }
        if (parsed?.updatedAt && parsed.updatedAt >= stamp()) { conflicts++; continue; }
      }
      await gh.file({ path, content: document, message: `Sync usage ${row.date}`, branch: 'main', signal });
      sent[row.date] = fingerprint(row);
      uploaded++;
      await save({ ...state, sent, lastSuccessAt: stamp() });
    }
    lastRun = { uploaded, unchanged, conflicts, pending: pendingRows.length - uploaded - unchanged };
    phase = lastRun.pending > 0 ? 'partial' : uploaded > 0 ? 'synced' : 'no-changes';
    checkedAt = stamp();
    await save({ ...state, sent });
  }

  function kick(force = false) {
    if (running || !state?.enabled || lifetime.signal.aborted) return running;
    if (!force && !auto) return undefined;
    clearTimeout(timer);
    cycle = new AbortController();
    const { signal } = cycle;
    running = run(signal).catch(error => {
      if (signal.aborted) return;
      detail = mapError(error);
      phase = detail === ERROR.NETWORK || detail === ERROR.RATE_LIMIT ? 'will-retry' : 'error';
    }).finally(() => {
      running = null; cycle = undefined;
      if (!signal.aborted) { checkedAt = stamp(); plan(); }
    });
    return running;
  }

  async function stop() {
    clearTimeout(timer);
    cycle?.abort();
    await running?.catch(() => {});
  }

  async function loadDevices(hit) {
    if (!state?.repository || !hit) return devices;
    if (now() - devicesAt < 60_000) return devices;
    try {
      const gh = client(state.repository, hit.value);
      const listing = await gh.list({ path: 'usage' });
      const found = [];
      for (const folder of (Array.isArray(listing) ? listing : []).filter(row => row.type === 'dir').slice(0, 8)) {
        const files = await gh.list({ path: `usage/${folder.name}` });
        const dates = (Array.isArray(files) ? files : []).map(row => row.name?.replace(/\.json$/, ''))
          .filter(name => /^\d{4}-\d\d-\d\d$/.test(name)).sort();
        if (dates.length) found.push({ deviceId: folder.name, latest: dates.at(-1), days: dates.length });
      }
      devices = found; devicesAt = now();
    } catch { /* Keep the last known list. */ }
    return devices;
  }

  async function publish(next) {
    await save(next);
    const hit = await token();
    return {
      repository: next.repository, enabled: next.enabled, paired: true, hasCredential: Boolean(hit),
      authMode: next.authMode ?? (hit?.ref === OAUTH_REF ? 'oauth' : hit ? 'pat' : null),
      account: account?.login ?? null, deviceId: next.deviceId, deviceLabel: next.deviceLabel,
      phase, detail, checkedAt, lastRun, lastSuccessAt: next.lastSuccessAt ?? null,
      deployedAt: next.deployedAt ?? null, devices: await loadDevices(hit),
    };
  }

  async function status() {
    await load();
    if (!state) {
      const hit = await token();
      return { repository: null, enabled: false, paired: false, hasCredential: Boolean(hit),
        authMode: hit?.ref === OAUTH_REF ? 'oauth' : hit ? 'pat' : null, account: account?.login ?? null,
        deviceId: null, deviceLabel: null, dataSource: LEDGER_SOURCE, phase, detail, checkedAt, lastRun,
        lastSuccessAt: null, deployedAt: null, devices: [] };
    }
    const hit = await token();
    return { ...await publish(state), authMode: state.authMode ?? (hit?.ref === OAUTH_REF ? 'oauth' : hit ? 'pat' : null) };
  }

  async function deploy(input, signal, hit) {
    const repository = normalize(input.repository);
    if (!repository) throw code(ERROR.INVALID);
    if (state && repository !== state.repository) throw code(ERROR.LOCKED);
    const label = typeof input.deviceLabel === 'string' ? input.deviceLabel.trim() : '';
    if (!validLabel(label)) throw code(ERROR.INVALID);
    const gh = client(repository, hit.value);
    let meta = await gh.repo({ signal });
    let created = false;
    if (!meta) {
      await gh.createRepo({ signal });
      created = true;
      for (let i = 0; i < 12 && !meta; i++) {
      signal.throwIfAborted();
      meta = await gh.repo({ signal });
      if (!meta) await new Promise(resolve => setTimeout(resolve, 1000));
      }
      if (!meta) throw code(ERROR.NOT_FOUND);
    }
    if (meta.private !== true || meta.owner?.type !== 'User'
        || String(meta.owner.login).toLowerCase() !== repository.split('/')[0]) throw code(ERROR.NOT_PRIVATE);
    const branch = meta.default_branch || 'main';
    let sha = await gh.branch(branch, { signal });
    for (let i = 0; i < 12 && !sha; i++) {
      signal.throwIfAborted();
      await new Promise(resolve => setTimeout(resolve, 1000));
      sha = await gh.branch(branch, { signal });
    }
    if (!sha) throw code(ERROR.NOT_FOUND);
    const files = await template();
    const failed = [];
    for (const file of files) {
      try {
        await gh.file({ path: file.path, content: file.content, message: `Deploy dashboard ${file.path}`, branch, signal });
      } catch (error) {
        if (mapError(error) === ERROR.PERMISSION && file.path.startsWith('.github/')) {
          failed.push({ path: file.path, reason: 'WORKFLOW_SCOPE' });
          continue;
        }
        throw error;
      }
    }
    let triggered = false;
    if (!failed.length) {
      try { await gh.trigger({ branch, signal }); triggered = true; } catch {}
    }
    const next = {
      version: 1, repository, deviceId: state?.deviceId ?? randomUUID(), deviceLabel: label,
      enabled: true, authMode: isOAuthToken(hit.value) ? 'oauth' : 'pat',
      sent: state?.sent ?? {}, deployedAt: stamp(), lastSuccessAt: state?.lastSuccessAt,
    };
    await publish(next);
    phase = 'checking'; detail = null;
    kick();
    return { created, branch, files: files.length - failed.length, triggered, failed };
  }

  async function act(input, signal) {
    await load();
    const action = input?.action;
    if (action === 'login') {
      oauth = { ...await auth.begin({ signal }), status: 'pending' };
      return status();
    }
    if (action === 'poll') {
      if (!oauth || oauth.status !== 'pending') throw code(ERROR.OAUTH_EXPIRED);
      if (now() > oauth.startedAt + oauth.expiresIn * 1000) { oauth = null; throw code(ERROR.OAUTH_EXPIRED); }
      let result;
      try {
        result = await auth.poll({ clientId: oauth.clientId, deviceCode: oauth.deviceCode, signal });
      } catch (error) {
        if (error?.code === 'EXPIRED') { oauth = null; throw code(ERROR.OAUTH_EXPIRED); }
        if (error?.code === 'DENIED') { oauth = null; throw code(ERROR.OAUTH_DENIED); }
        throw error;
      }
      if (result.status === 'pending') return status();
      if (result.status === 'slow') { oauth.interval = result.interval ?? 10; return status(); }
      await credentials.set(OAUTH_REF, result.token);
      oauth = null;
      void auth.account(result.token, signal).then(hit => { account = hit; }).catch(() => {});
      return status();
    }
    if (action === 'cancel') { oauth = null; return status(); }
    if (action === 'logout') {
      await credentials.unset(OAUTH_REF).catch(() => {});
      oauth = null; account = null;
      if (state) { await stop(); await publish({ ...state, enabled: false }); phase = 'paused'; }
      return status();
    }
    if (action === 'pause') {
      if (state) { await stop(); await publish({ ...state, enabled: false }); phase = 'paused'; }
      return status();
    }
    if (action === 'resume') {
      if (!state) throw code(ERROR.NO_PAIR);
      if (!await token()) throw code(ERROR.NO_CREDENTIAL);
      await publish({ ...state, enabled: true });
      phase = 'checking'; detail = null; kick();
      return status();
    }
    if (action === 'sync') {
      if (!state?.enabled) throw code(ERROR.NO_PAIR);
      kick();
      return status();
    }
    if (action === 'connect') {
      const repository = normalize(input.repository);
      if (!repository) throw code(ERROR.INVALID);
      if (state && repository !== state.repository) throw code(ERROR.LOCKED);
      const label = typeof input.deviceLabel === 'string' ? input.deviceLabel.trim() : '';
      if (!validLabel(label)) throw code(ERROR.INVALID);
      const supplied = typeof input.token === 'string' ? input.token : undefined;
      if (supplied && !isPat(supplied) && !isOAuthToken(supplied)) throw code(ERROR.INVALID);
      const hit = supplied ? { value: supplied, ref: isOAuthToken(supplied) ? OAUTH_REF : PAT_REF } : await token();
      if (!hit) throw code(ERROR.NO_CREDENTIAL);
      await client(repository, hit.value).repo({ signal }).then(meta => {
        if (!meta) throw code(ERROR.NOT_FOUND);
        if (meta.private !== true || meta.owner?.type !== 'User'
            || String(meta.owner.login).toLowerCase() !== repository.split('/')[0]) throw code(ERROR.NOT_PRIVATE);
      });
      if (supplied) await credentials.set(hit.ref, supplied);
      await stop();
      await publish({
        version: 1, repository, deviceId: state?.deviceId ?? randomUUID(), deviceLabel: label,
        enabled: true, authMode: isOAuthToken(hit.value) ? 'oauth' : 'pat',
        sent: state?.sent ?? {}, lastSuccessAt: state?.lastSuccessAt,
      });
      phase = 'checking'; detail = null; kick();
      return status();
    }
    if (action === 'deploy') {
      const hit = typeof input.token === 'string'
        ? { value: input.token, ref: isOAuthToken(input.token) ? OAUTH_REF : PAT_REF }
        : await token();
      if (!hit) throw code(ERROR.NO_CREDENTIAL);
      if (typeof input.token === 'string') await credentials.set(hit.ref, input.token);
      await stop();
      const result = await deploy(input, signal, hit);
      return { ...await status(), deploy: result };
    }
    throw code(ERROR.INVALID);
  }

  async function action(input, signal) {
    await load();
    if (acting) throw code(ERROR.BUSY);
    const outer = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
    const work = act(input, outer);
    acting = work;
    try { return await work; }
    finally { acting = null; }
  }

  async function close() {
    lifetime.abort();
    await stop();
    await acting?.catch(() => {});
  }

  return {
    load, status, action, close, templateZip,
    oauth: () => (oauth ? {
      pending: oauth.status === 'pending', userCode: oauth.userCode,
      verificationUri: oauth.verificationUri, interval: oauth.interval,
      expiresAt: new Date(oauth.startedAt + oauth.expiresIn * 1000).toISOString(),
    } : null),
    checkOnce: async () => { await load(); await kick(true); },
  };
}
