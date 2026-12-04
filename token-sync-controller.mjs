import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildState, readLocalState } from './context-insights-host.mjs';
import { readContextInsights } from './context-insights.mjs';
import { createGitHubSyncClient } from './github.mjs';
import { saveState } from './usage.mjs';

export const credentialRef = 'DSH_TOKEN_SYNC_PAT';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const label = /^[\p{L}\p{N} ._()（）-]{1,32}$/u;
const repositoryName = /^([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\/([A-Za-z0-9._-]{1,100})$/;
const emptyCounts = () => ({ uploaded: 0, unchanged: 0, pending: 0, conflicts: 0 });
const known = new Set(['INVALID_INPUT', 'BUSY', 'MISSING_CREDENTIAL', 'MIGRATION_REQUIRED', 'NOT_ENABLED',
  'REPOSITORY_LOCKED', 'NOT_PRIVATE_PERSONAL', 'WRONG_BRANCH', 'AUTHENTICATION', 'PERMISSION', 'RATE_LIMIT',
  'NETWORK', 'BAD_RESPONSE', 'STORAGE']);
const stamp = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) && Number.isFinite(Date.parse(value));
const validLabel = value => typeof value === 'string' && label.test(value) && !/^(?:github_pat_|gh[pousr]_|sk-)/i.test(value);
const isRepositoryPAT = value => typeof value === 'string' && /^github_pat_[A-Za-z0-9_]{20,245}$/.exec(value)?.[0] === value;

export function normalizeRepository(value) {
  if (typeof value !== 'string' || value.length > 140) return null;
  const match = repositoryName.exec(value);
  if (!match || match[0] !== value || match[1].length > 39 || ['.', '..'].includes(match[2]) || /\.git$/i.test(match[2])) return null;
  return value.toLowerCase();
}

function clientOptions(repository, token) {
  const [owner, repo] = repository.split('/');
  // With no branch override, the client checks and uses GitHub's current default.
  return { owner, repo, token };
}

export function errorCode(error) {
  if (error?.code === 'REPO_UNAVAILABLE') return 'REPOSITORY_NOT_FOUND';
  if (['CONTENTS_UNAVAILABLE', 'VALIDATION_FAILED'].includes(error?.code)) return 'PERMISSION';
  if (['UPSTREAM', 'CANCELLED', 'CONFLICT', 'REDIRECT'].includes(error?.code) || error?.name === 'AbortError') return 'NETWORK';
  return known.has(error?.code) ? error.code : 'STORAGE';
}

function fail(code) { return Object.assign(new Error(code), { code }); }

async function readDocument(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
}

function checkSettings(raw) {
  if (raw === undefined) return null;
  const repository = normalizeRepository(raw?.repository);
  if (!raw || raw.version !== 1 || !repository || typeof raw.enabled !== 'boolean' ||
    !uuid.test(raw.deviceId ?? '') || !validLabel(raw.deviceLabel) || Object.keys(raw).length !== 5) throw fail('STORAGE');
  return { ...raw, repository };
}

function checkLedger(raw, { deviceId, repository }) {
  if (raw === undefined) return { deviceId, repository, sent: {} };
  if (raw?.deviceId !== deviceId || raw.repository !== repository || !raw.sent || typeof raw.sent !== 'object' || Array.isArray(raw.sent) ||
    (raw.lastSuccessAt !== undefined && !stamp(raw.lastSuccessAt))) throw fail('STORAGE');
  return raw;
}

async function historyReady(connection) {
  const peer = connection.browserPeer;
  if (peer?.principal?.kind !== 'owner') return false;
  const result = await connection.createSharedFetchHandler('/api').fetch({
    method: 'POST', url: 'http://localhost/api/dsh-context/overview',
    async json() { return { part: 'summary', scope: { range: '30d', coverage: 'all' } }; },
  }, peer);
  if (result.status !== 200) return false;
  const data = await result.json();
  const c = data?.value?.summary?.coverage;
  return data?.ok === true && c?.complete === true && c.running === false &&
    Number.isSafeInteger(c.total) && c.total >= 0 && c.total === c.covered &&
    ['remaining', 'failed', 'unsupported', 'unreadable'].every(key => c[key] === 0);
}

const fingerprint = row => JSON.stringify([row.updatedAt, row.totalTokens, row.sessions, row.deviceLabel]);

async function uploadChanged(snapshots, ledger, upload, persist, signal, max = 12) {
  const pending = snapshots.filter(row => ledger.sent[row.date] !== fingerprint(row));
  // Today first, followed by the oldest historical dates, so an active day doesn't starve backfill.
  if (pending.length > 1) pending.unshift(pending.pop());
  let uploaded = 0, unchanged = 0, conflicts = 0;
  for (const row of pending.slice(0, max)) {
    signal?.throwIfAborted();
    try {
      const result = await upload(row, { signal });
      if (result.status === 'uploaded') uploaded++;
      else if (result.status === 'unchanged') unchanged++;
      else { conflicts++; continue; }
      ledger.sent[row.date] = fingerprint(row);
      await persist(ledger);
    } catch (error) {
      if (['SNAPSHOT_CONFLICT', 'UNSAFE_REMOTE'].includes(error?.code)) { conflicts++; continue; }
      throw error;
    }
  }
  return { uploaded, unchanged, conflicts, pending: pending.length - uploaded - unchanged };
}

// Keep I/O injectable so real routing and authorization are not used in offline tests.
export function createTokenSyncController({ folder, connection, credentials, adoptExisting = false,
  makeClient = createGitHubSyncClient, readDays = readContextInsights, checkCoverage = historyReady,
  intervalMs = 5 * 60_000, now = Date.now, auto = true } = {}) {
  const configFile = join(folder, 'token-sync-settings.json');
  const stateFile = join(folder, 'context-insights-state.json');
  // Never reuse or overwrite an unbound acknowledgement from the legacy writer.
  const ledgerFile = join(folder, 'token-sync-github-ack.json');
  const legacyLedgerFile = join(folder, 'context-insights-github-ack.json');
  const lifetime = new AbortController();
  let settings, original, ledger, timer, task, cycle, action, initialization;
  let phase = 'setup', checkedAt = null, counts = emptyCounts(), detail = null, nextTry = 0;
  const currentStamp = () => new Date(now()).toISOString();

  async function getToken() {
    if (!settings) return undefined; // First pairing always needs a new, explicitly supplied token.
    const found = await credentials.resolve(credentialRef);
    if (found?.source === 'file' && isRepositoryPAT(found.value)) return found.value;
    return undefined;
  }

  function start() {
    return initialization ??= (async () => {
      try {
        settings = checkSettings(await readDocument(configFile));
        original = await readLocalState(stateFile);
        const existing = await readDocument(ledgerFile);
        if ((!settings && existing !== undefined) || (settings && original && settings.deviceId !== original.deviceId) ||
          (!original && (existing !== undefined || await readDocument(legacyLedgerFile) !== undefined))) throw fail('STORAGE');
        if (settings) ledger = checkLedger(existing, settings);
        if (!settings && original && !adoptExisting) phase = 'migration-required';
        else phase = settings ? settings.enabled ? 'checking' : 'paused' : 'setup';
      } catch { phase = 'configuration-error'; }
      if (settings?.enabled && phase !== 'configuration-error' && auto && !lifetime.signal.aborted) kick();
    })();
  }

  function schedule(delay = intervalMs) {
    clearTimeout(timer);
    if (auto && settings?.enabled && phase !== 'configuration-error' && !lifetime.signal.aborted) {
      timer = setTimeout(kick, delay);
      timer.unref?.();
    }
  }

  async function collect(signal) {
    phase = 'checking';
    detail = null;
    counts = emptyCounts();
    const token = await getToken();
    if (!token) { phase = 'waiting-for-credential'; return; }
    if (!await checkCoverage(connection)) { phase = 'insights-not-ready'; return; }
    signal.throwIfAborted();
    const rows = await readDays(connection, signal);
    if (!rows.length || rows.length > 5000) { phase = 'no-usable-days'; return; }
    const before = await readLocalState(stateFile);
    if (before && before.deviceId !== settings.deviceId || !before && Object.keys(ledger.sent).length) throw fail('STORAGE');
    const current = buildState(before ?? { deviceId: settings.deviceId, snapshots: [] }, settings.deviceLabel, rows, now());
    signal.throwIfAborted();
    if (current !== before) await saveState(stateFile, current);
    const client = makeClient(clientOptions(settings.repository, token));
    counts = await uploadChanged(current.snapshots, ledger, async (row, options) => {
      const result = await client.upload(row, options);
      if (result.status === 'uploaded') ledger.lastSuccessAt = currentStamp();
      return result;
    }, value => saveState(ledgerFile, value), signal);
    phase = counts.pending ? 'partial' : counts.uploaded ? 'synced' : 'no-changes';
  }

  function kick() {
    if (!settings?.enabled || lifetime.signal.aborted || phase === 'configuration-error') return undefined;
    if (task) return task;
    clearTimeout(timer);
    if (now() < nextTry) { schedule(Math.max(intervalMs, nextTry - now())); return undefined; }
    cycle = new AbortController();
    const { signal } = cycle;
    task = collect(signal).catch(error => {
      if (signal.aborted) return;
      detail = errorCode(error);
      phase = detail === 'STORAGE' ? 'configuration-error' : 'will-retry';
      const backoff = detail === 'PERMISSION' || detail === 'AUTHENTICATION' ? 15 * 60_000 : intervalMs;
      nextTry = now() + Math.max(backoff, Number.isFinite(error?.retryAfterMs) ? error.retryAfterMs : 0);
    }).finally(() => {
      checkedAt = currentStamp();
      task = undefined;
      cycle = undefined;
      if (!signal.aborted) schedule();
    });
    return task;
  }

  async function halt() {
    clearTimeout(timer);
    cycle?.abort();
    await task;
  }

  async function status() {
    await start();
    const hasCredential = Boolean(await getToken());
    return { repository: settings?.repository ?? null, enabled: settings?.enabled === true, hasCredential,
      deviceId: settings?.deviceId ?? original?.deviceId ?? null,
      deviceLabel: settings?.deviceLabel ?? original?.snapshots.at(-1)?.deviceLabel ?? null,
      phase, checkedAt, lastSuccessAt: ledger?.lastSuccessAt ?? null, counts: { ...counts }, code: detail };
  }

  async function perform(input, requestSignal) {
    await start();
    if (phase === 'configuration-error') throw fail('STORAGE');
    const signal = requestSignal ? AbortSignal.any([requestSignal, lifetime.signal]) : lifetime.signal;
    signal.throwIfAborted();
    const kind = input?.action;
    if (kind === 'sync') {
      if (!settings?.enabled) throw fail('NOT_ENABLED');
      kick();
    } else if (kind === 'pause') {
      if (settings) {
        await halt();
        try {
          const next = { ...settings, enabled: false };
          await saveState(configFile, next);
          settings = next;
        } catch (error) { schedule(); throw error; }
        phase = 'paused'; detail = null;
      }
    } else if (kind === 'connect') {
      if (!settings && original && !adoptExisting) throw fail('MIGRATION_REQUIRED');
      const repository = normalizeRepository(input.repository);
      if (!repository) throw fail('INVALID_INPUT');
      if (settings && repository !== settings.repository) throw fail('REPOSITORY_LOCKED');
      const deviceLabel = typeof input.deviceLabel === 'string' ? input.deviceLabel.trim() : '';
      if (!validLabel(deviceLabel) || (input.token !== undefined && !isRepositoryPAT(input.token))) throw fail('INVALID_INPUT');
      const token = input.token ?? await getToken();
      if (!token) throw fail('MISSING_CREDENTIAL');
      await makeClient(clientOptions(repository, token)).checkRepository({ signal });
      signal.throwIfAborted();
      await halt();
      try {
        signal.throwIfAborted();
        const deviceId = settings?.deviceId ?? original?.deviceId ?? randomUUID();
        if (input.token !== undefined) await credentials.set(credentialRef, token);
        const candidate = { version: 1, repository, enabled: true, deviceId, deviceLabel };
        await saveState(configFile, candidate);
        settings = candidate;
        ledger ??= { deviceId, repository, sent: {} };
        nextTry = 0;
        phase = 'checking'; detail = null;
      } catch (error) { schedule(); throw error; }
      if (auto) kick();
    } else throw fail('INVALID_INPUT');
    return status();
  }

  async function run(input, signal) {
    if (action) throw fail('BUSY');
    action = perform(input, signal);
    try { return await action; }
    finally { action = undefined; }
  }

  async function close() {
    lifetime.abort();
    await halt();
    await initialization;
    await action?.catch(() => {});
  }

  return { start, status, run, close, checkOnce: async () => { await start(); await kick(); } };
}
