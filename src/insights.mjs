const URL = 'http://localhost/api/dsh-context/overview';
export const SOURCE = 'dsh-context/overview-days';

const isCount = value => Number.isSafeInteger(value) && value >= 0;
const isDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

function handler(connection) {
  const peer = connection.browserPeer;
  if (peer?.principal?.kind !== 'owner') throw Object.assign(new Error('NO_OWNER'), { code: 'NO_OWNER' });
  return { handler: connection.createSharedFetchHandler('/api'), peer };
}

/** Fail closed unless the Insights projection is fully covered. */
export async function ready(connection) {
  if (!connection?.browserPeer) return false;
  const { handler: route, peer } = handler(connection);
  const response = await route.fetch({
    method: 'POST', url: URL,
    async json() { return { part: 'summary', scope: { range: '30d', coverage: 'all' } }; },
  }, peer);
  if (response.status !== 200) return false;
  const value = await response.json().catch(() => null);
  const c = value?.value?.summary?.coverage;
  return value?.ok === true && c?.complete === true && c.running === false
    && isCount(c.total) && c.total === c.covered
    && ['remaining', 'failed', 'unsupported', 'unreadable'].every(key => c[key] === 0);
}

/** Native daily aggregates only: date, billed tokens, session count. */
export async function days(connection, signal) {
  signal?.throwIfAborted();
  const { handler: route, peer } = handler(connection);
  const response = await route.fetch({
    method: 'POST', url: URL, signal,
    async json() { return { part: 'days', scope: { coverage: 'all' } }; },
  }, peer);
  signal?.throwIfAborted();
  if (response.status !== 200) throw Object.assign(new Error('INSIGHTS_HTTP'), { code: 'INSIGHTS_HTTP' });
  const value = await response.json();
  if (value?.ok !== true || !Array.isArray(value.value?.days) || !value.value.revision) {
    throw Object.assign(new Error('INSIGHTS_BAD'), { code: 'INSIGHTS_BAD' });
  }
  const seen = new Set();
  return value.value.days.map(row => {
    if (!isDay(row?.key) || !isCount(row.tokens) || !isCount(row.sessions) || seen.has(row.key)) {
      throw Object.assign(new Error('INSIGHTS_BAD'), { code: 'INSIGHTS_BAD' });
    }
    seen.add(row.key);
    return { date: row.key, totalTokens: row.tokens, sessions: row.sessions };
  }).sort((a, b) => a.date.localeCompare(b.date, 'en'));
}
