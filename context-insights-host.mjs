import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { isCount, isDate, readContextInsights, source } from './context-insights.mjs';
import { saveState } from './usage.mjs';

export const name = 'dsh-token-dashboard-context-insights';
export const inject = ['connection'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const label = /^[\p{L}\p{N} ._()（）-]{1,32}$/u;
const correctTime = time => typeof time === 'string' && !Number.isNaN(Date.parse(time));

export async function readLocalState(file) {
  let text;
  try { text = await readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
  const value = JSON.parse(text);
  if (value?.schema !== 2 || value.source !== source || !uuid.test(value.deviceId) || !Array.isArray(value.snapshots) ||
      new Set(value.snapshots.map(row => row?.date)).size !== value.snapshots.length ||
      value.snapshots.some(row => row?.schema !== 2 || row.source !== source || row.deviceId !== value.deviceId ||
        !isDate(row.date) || !isCount(row.totalTokens) || !isCount(row.sessions) || !correctTime(row.updatedAt))) {
    throw new Error('本地上下文洞察状态无效');
  }
  return value;
}

export function buildState(previous, deviceLabel, rows, now = Date.now(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const deviceId = previous?.deviceId ?? randomUUID();
  const before = new Map(previous?.snapshots.map(row => [row.date, row]));
  const snapshots = rows.map(({ date, totalTokens, sessions }) => {
    const old = before.get(date);
    const unchanged = old?.totalTokens === totalTokens && old?.sessions === sessions && old?.deviceLabel === deviceLabel;
    const updatedAt = unchanged ? old.updatedAt : new Date(old ? Math.max(now, Date.parse(old.updatedAt) + 1) : now).toISOString();
    return { schema: 2, source, deviceId, deviceLabel, date, updatedAt, totalTokens, sessions };
  });
  if (previous && previous.timeZone === timeZone && JSON.stringify(previous.snapshots) === JSON.stringify(snapshots)) return previous;
  return { schema: 2, source, deviceId, timeZone, checkedAt: new Date(now).toISOString(), syncEnabled: false,
    dayCount: snapshots.length, latest: snapshots.at(-1) ?? null, snapshots };
}

export async function refreshContextState(connection, file, deviceLabel, signal) {
  const previous = await readLocalState(file);
  const days = await readContextInsights(connection, signal);
  const next = buildState(previous, deviceLabel, days);
  signal?.throwIfAborted();
  if (next !== previous) await saveState(file, next);
  return next;
}

export function apply(ctx, config = {}) {
  const deviceLabel = (config.deviceLabel ?? 'DSH Host').trim();
  const intervalMinutes = config.intervalMinutes ?? 5;
  // This entry is intentionally local-only until the GitHub workflow accepts schema 2.
  if (Object.keys(config).some(key => !['deviceLabel', 'intervalMinutes', 'syncEnabled'].includes(key)) ||
      !label.test(deviceLabel) || !Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 60 ||
      (config.syncEnabled !== undefined && config.syncEnabled !== false)) throw new Error('上下文洞察采集器只接受本机试采集配置');
  const home = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh');
  if (!isAbsolute(home)) throw new Error('DSH_HOME 无效');
  const file = join(home, 'data', 'token-dashboard', 'context-insights-state.json');
  ctx.effect(() => {
    const controller = new AbortController();
    let task, timer;
    function run() {
      if (controller.signal.aborted) return;
      task = refreshContextState(ctx.connection, file, deviceLabel, controller.signal).catch(() => {
        if (!controller.signal.aborted) console.warn('[Token 用量] 当前未能读取上下文洞察，保留上一次本地统计');
      }).finally(() => {
        if (controller.signal.aborted) return;
        timer = setTimeout(run, intervalMinutes * 60_000);
        timer.unref?.();
      });
    }
    run();
    return async () => { controller.abort(); clearTimeout(timer); await task; };
  });
}
