import { readFile } from 'node:fs/promises';

/**
 * Daily totals from the dsh-cost-meter ledger.
 *
 * The ledger is the plugin's own durable aggregate: one entry per Beijing
 * calendar day with the billed token buckets, call count, cost and sessions.
 * We only sum the four token buckets the plugin itself displays as "tokens";
 * reasoning is a subset already reflected in output and must not double count.
 */
export const SOURCE = 'dsh-cost-meter';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const buckets = ['input', 'output', 'cacheRead', 'cacheWrite'];

const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

export async function readLedger(file) {
  const raw = JSON.parse(await readFile(file, 'utf8'));
  if (raw?.version !== 1 || !raw.days || typeof raw.days !== 'object' || Array.isArray(raw.days)) {
    throw Object.assign(new Error('LEDGER_INVALID'), { code: 'LEDGER' });
  }
  const rows = [];
  for (const [date, day] of Object.entries(raw.days)) {
    if (!DAY.test(date) || !day || typeof day !== 'object') continue;
    const totalTokens = buckets.reduce((sum, key) => sum + count(day[key]), 0);
    if (totalTokens === 0) continue;
    const models = [];
    for (const [key, entry] of Object.entries(day.byProviderModel ?? {})) {
      if (!entry || typeof entry !== 'object') continue;
      const separator = key.indexOf(':');
      const provider = separator > 0 ? key.slice(0, separator) : key;
      const model = separator > 0 ? key.slice(separator + 1) : key;
      if (!provider || !model) continue;
      const tokens = buckets.reduce((sum, bucket) => sum + count(entry[bucket]), 0);
      const calls = count(entry.calls);
      if (tokens === 0 && calls === 0) continue;
      models.push({ provider, model, calls, tokens, cost: Number.isFinite(entry.cost) ? entry.cost : 0 });
    }
    models.sort((a, b) => b.tokens - a.tokens || a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model));
    rows.push({
      date,
      totalTokens,
      sessions: Array.isArray(day.sessions) ? day.sessions.length : 0,
      calls: count(day.calls),
      cost: Number.isFinite(day.cost) ? day.cost : 0,
      models,
    });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date, 'en'));
}
