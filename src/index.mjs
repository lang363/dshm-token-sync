import { createController, mapError } from './controller.mjs';
import { fetchGitHub } from './github-fetch.mjs';

export const name = 'dshm-token-sync';
export const inject = ['connection', 'credentials'];
const HOMES = Symbol.for('dshm-token-sync.homes');
const MAX_BODY = 8192;
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const STATUS = {
  INVALID: 400, FORBIDDEN: 403, BUSY: 409, NO_PAIR: 409, LOCKED: 409,
  NO_CREDENTIAL: 422, NOT_PRIVATE: 422, AUTHENTICATION: 422, PERMISSION: 422,
  NOT_FOUND: 422, OAUTH_EXPIRED: 410, OAUTH_DENIED: 403,
  RATE_LIMIT: 429, NETWORK: 502, STORAGE: 503, INSIGHTS: 503, TEMPLATE: 503,
};

function local(request, writing = false) {
  const host = request.headers.get('host') ?? '';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)) return false;
  try {
    const parsed = new URL(`http://${host}`);
    if (!LOOPBACK.has(parsed.hostname)) return false;
    const site = request.headers.get('sec-fetch-site');
    if (site && !['same-origin', 'none'].includes(site)) return false;
    const origin = request.headers.get('origin');
    if (!origin) return !writing;
    const source = new URL(origin);
    return source.origin === origin && ['http:', 'https:'].includes(source.protocol)
      && new URL(`${source.protocol}//${host}`).origin === source.origin;
  } catch { return false; }
}

function actionBody(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (['login', 'poll', 'cancel', 'logout', 'pause', 'resume', 'sync'].includes(value.action)) {
    return keys.length === 1;
  }
  if (value.action !== 'connect' && value.action !== 'deploy') return false;
  return typeof value.repository === 'string' && typeof value.deviceLabel === 'string'
    && keys.every(key => ['action', 'repository', 'deviceLabel', 'token'].includes(key))
    && (value.token === undefined || typeof value.token === 'string');
}

export function routes(controller, respond = (body, init) => new Response(body, init)) {
  const json = (value, status = 200) => respond(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
  const refuse = value => json({ ok: false, code: value }, STATUS[value] ?? 503);
  const view = status => ({ ...status, oauth: controller.oauth() });
  return [
    { path: '/api/dshm-token-sync/status', methods: ['GET'], requestBody: 'buffered',
      async fetch(request) {
        if (!local(request)) return refuse('FORBIDDEN');
        try { return json({ ok: true, status: view(await controller.status()) }); }
        catch (error) { return refuse(mapError(error)); }
      } },
    { path: '/api/dshm-token-sync/template', methods: ['GET'], requestBody: 'buffered',
      async fetch(request) {
        if (!local(request)) return refuse('FORBIDDEN');
        try {
          return respond(await controller.templateZip(), { status: 200, headers: {
            'Content-Type': 'application/zip', 'Cache-Control': 'no-store',
            'Content-Disposition': 'attachment; filename="dshm-token-dashboard.zip"',
          } });
        } catch { return refuse('TEMPLATE'); }
      } },
    { path: '/api/dshm-token-sync/action', methods: ['POST'], requestBody: 'buffered',
      async fetch(request) {
        if (!local(request, true) || request.headers.get('X-DSHM-Token-Sync') !== '1') return refuse('FORBIDDEN');
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')
            || Number(request.headers.get('content-length')) > MAX_BODY) return refuse('INVALID');
        let body;
        try {
          const raw = await request.text();
          if (Buffer.byteLength(raw) > MAX_BODY) return refuse('INVALID');
          body = JSON.parse(raw);
          if (!actionBody(body)) return refuse('INVALID');
        } catch { return refuse('INVALID'); }
        try { return json({ ok: true, status: view(await controller.action(body, request.signal)) }); }
        catch (error) { return refuse(mapError(error)); }
      } },
  ];
}

export function apply(ctx, config = {}) {
  const home = process.env.DSH_HOME?.trim();
  if (!home) throw new Error('DSH_HOME is required');
  const folder = `${home}/data/dshm-token-sync`;
  const controller = createController({
    folder, connection: ctx.connection, credentials: ctx.credentials,
    fetchImpl: fetchGitHub,
  });
  ctx.effect(() => {
    const homes = globalThis[HOMES] ??= new Set();
    if (homes.has(folder)) throw new Error('dshm-token-sync is already running');
    homes.add(folder);
    void controller.load().catch(() => {});
    return async () => { try { await controller.close(); } finally { homes.delete(folder); } };
  });
  for (const route of routes(controller)) ctx.connection.fetch.register(route);
}
