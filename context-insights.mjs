const OVERVIEW_URL = 'http://localhost/api/dsh-context/overview';

export const source = 'dsh-context/overview-days';
export const isCount = n => Number.isSafeInteger(n) && n >= 0;

export function isDate(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(key)) return false;
  const date = new Date(`${key}T00:00:00.000Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === key;
}

export async function readContextInsights(connection, signal) {
  signal?.throwIfAborted();
  // Dispatch in-process, through the exact owner-only route that the UI uses.
  // The hard-coded URL is a Request identifier; it is never fetched over a socket.
  const handler = connection.createSharedFetchHandler('/api');
  const peer = connection.browserPeer;
  if (peer?.principal?.kind !== 'owner') throw new Error('本机所有者连接不可用');
  const request = { url: OVERVIEW_URL, method: 'POST', signal,
    async json() { return { part: 'days', scope: { coverage: 'all' } }; } };
  const response = await handler.fetch(request, peer);
  signal?.throwIfAborted();
  if (response.status !== 200) throw new Error('上下文洞察统计接口不可用');
  const payload = await response.json();
  if (payload?.ok !== true || !Array.isArray(payload.value?.days) || !payload.value.revision) {
    throw new Error('上下文洞察未返回每日统计');
  }
  const seen = new Set();
  return payload.value.days.map(row => {
    if (!isDate(row?.key) || !isCount(row.tokens) || !isCount(row.sessions) || seen.has(row.key)) {
      throw new Error('上下文洞察每日统计格式不符');
    }
    seen.add(row.key);
    // Never retain user content, session identifiers, or estimated cost.
    return { date: row.key, totalTokens: row.tokens, sessions: row.sessions };
  }).sort((a, b) => a.date.localeCompare(b.date, 'en'));
}
