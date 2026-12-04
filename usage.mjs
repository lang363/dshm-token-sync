import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';

const counted = ['inputTokens', 'outputTokens', 'totalTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'];
const fields = ['requests', 'missingUsage', ...counted];
const dayMs = 86_400_000;
const dateShape = /^\d{4}-\d{2}-\d{2}$/;
const uuidShape = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const count = n => Number.isSafeInteger(n) && n >= 0;
// Permit ordinary model IDs, not URLs, paths, user names with spaces or arbitrary labels.
const modelId = value => {
  if (typeof value !== 'string' || /^(?:sk-|gh[pousr]_|github_pat_)/i.test(value)) return 'unknown';
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:+/@-]{0,95}$/.test(value)) return 'unknown';
  if (value.includes('..') || value.includes('//')) return 'unknown';
  return value;
};

export function beijingDate(milliseconds) {
  return new Date(milliseconds + dayMs / 3).toISOString().slice(0, 10);
}

function plus(a, b) {
  const result = a + b;
  if (!count(result)) throw new Error('用量超过安全整数范围');
  return result;
}

export function newState(now, backfill) {
  return { version: 1, deviceId: randomUUID(), cutoff: backfill ? 0 : now, cursors: {}, days: {}, destination: '', sent: {} };
}

function rowIsValid(row) {
  return row && typeof row.provider === 'string' && typeof row.model === 'string' &&
    fields.every(key => count(row[key])) && row.missingUsage <= row.requests;
}

function isDictionary(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function loadState(file) {
  let contents;
  try { contents = await readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
  const state = JSON.parse(contents);
  if (!state || state.version !== 1 || !uuidShape.test(state.deviceId) || !count(state.cutoff) ||
      typeof state.destination !== 'string' || !isDictionary(state.cursors) || !isDictionary(state.days) ||
      !isDictionary(state.sent) || Object.entries(state.cursors).some(([id, seq]) => !/^[\da-f]{64}$/.test(id) || !count(seq)) ||
      Object.entries(state.days).some(([day, value]) => !dateShape.test(day) || !value ||
        !count(value.stamp) || !isDictionary(value.rows) || !Object.values(value.rows).every(rowIsValid)) ||
      Object.entries(state.sent).some(([day, stamp]) => !dateShape.test(day) || !count(stamp))) {
    throw new Error('本地用量状态格式无效，未重置设备标识');
  }
  return state;
}

// Atomic checkpoint: counts and cursors are saved together. The Host is the only writer.
export async function saveState(file, state) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temp, 'wx', 0o600);
    try {
      await handle.writeFile(`${JSON.stringify(state)}\n`, 'utf8');
      await handle.sync();
    } finally { await handle.close(); }
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(() => {});
  }
}

function addEvent(state, event, now) {
  if (event.type !== 'assistant/message' || !count(event.time) || event.time < state.cutoff) return;
  const source = event.data?.message?.source;
  if (source?.kind !== 'model') return;
  const provider = modelId(source.provider), model = modelId(source.model);
  const day = beijingDate(event.time);
  if (!dateShape.test(day)) return;
  const key = JSON.stringify([provider, model]);
  const dayRecord = state.days[day];
  const previous = dayRecord?.rows[key];
  const row = { provider, model, ...Object.fromEntries(fields.map(field => [field, previous?.[field] ?? 0])) };
  // Some adapters leave the last usage sample in the stream settlement only.
  let usage = event.data.usage;
  if (usage === undefined && Array.isArray(event.data.stream)) {
    for (let i = event.data.stream.length - 1; i >= 0; i--) {
      const entry = event.data.stream[i];
      if (entry?.type === 'chunk' && entry.chunk?.type === 'usage') {
        usage = entry.chunk.usage;
        break;
      }
    }
  }
  row.requests = plus(row.requests, 1);
  if (!usage || !count(usage.inputTokens) || !count(usage.outputTokens)) {
    row.missingUsage = plus(row.missingUsage, 1);
  } else {
    const buckets = Object.fromEntries(counted.map(field => [field, count(usage[field]) ? usage[field] : 0]));
    // DSH defines inputTokens as uncached input; reasoning is already part of output.
    if (!count(usage.totalTokens)) {
      buckets.totalTokens = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens']
        .reduce((total, field) => plus(total, buckets[field]), 0);
    }
    for (const field of counted) row[field] = plus(row[field], buckets[field]);
  }
  const stamp = Math.max(now, (dayRecord?.stamp ?? 0) + 1);
  if (dayRecord) {
    dayRecord.stamp = stamp;
    dayRecord.rows[key] = row;
  } else {
    state.days[day] = { stamp, rows: { [key]: row } };
  }
}

// Reads only from committed local session storage. Fork prefixes are never replayed as new usage.
export async function collect(storage, state, { now = Date.now(), signal, onReadError = () => {} } = {}) {
  signal?.throwIfAborted();
  let changed = false;
  for (const item of await storage.list({ signal })) {
    signal?.throwIfAborted();
    if (item.formatStatus && item.formatStatus !== 'current') { onReadError(); continue; }
    const id = item.header.id;
    const key = createHash('sha256').update(id).digest('hex');
    const previous = state.cursors[key];
    if (previous !== undefined && count(item.eventCount) && previous === item.eventCount) continue;
    if (previous !== undefined && count(item.eventCount) && previous > item.eventCount) { onReadError(); continue; }
    let session;
    try {
      session = await storage.open(id, 'read', { signal });
      if (!count(session.inheritedEventCount)) throw new Error('缺少继承事件边界');
      let offset = Math.max(previous ?? 0, session.inheritedEventCount);
      while (true) {
        signal?.throwIfAborted();
        const { events } = await session.read(offset, 512, { signal });
        for (const event of events) {
          if (event.seq !== offset) throw new Error('会话事件序号不连续');
          addEvent(state, event, now);
          offset += 1;
          state.cursors[key] = offset;
          changed = true;
        }
        if (events.length === 0) break;
        if (count(item.eventCount) && offset >= item.eventCount) break;
      }
    } catch (error) {
      signal?.throwIfAborted();
      onReadError();
    } finally {
      if (session) await session.close().catch(onReadError);
    }
  }
  return changed;
}

export function pendingSnapshots(state, deviceLabel, now = Date.now()) {
  const today = beijingDate(now);
  const dates = Object.keys(state.days).sort();
  if (dates.includes(today)) dates.unshift(...dates.splice(dates.indexOf(today), 1));
  return (function* () {
    for (const date of dates) {
      const day = state.days[date];
      if (state.sent[date] === day.stamp) continue;
      const models = Object.entries(day.rows).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
        .map(([, row]) => Object.fromEntries(['provider', 'model', ...fields].map(field => [field, row[field]])));
      yield { stamp: day.stamp, snapshot: {
        schema: 1, deviceId: state.deviceId, deviceLabel, date, updatedAt: new Date(day.stamp).toISOString(), models,
      } };
    }
  })();
}
