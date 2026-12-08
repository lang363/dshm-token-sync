import { Buffer } from 'node:buffer';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { createTokenSyncController, errorCode } from './token-sync-controller.mjs';

export const name = 'dshm-token-sync';
export const inject = ['connection', 'credentials'];
const activeHomes = Symbol.for(`${name}.active-homes`);
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_BODY = 8192;
const errorStatus = new Map([
  ['INVALID_INPUT', 400], ['FORBIDDEN', 403], ['BUSY', 409], ['MIGRATION_REQUIRED', 409], ['NOT_ENABLED', 409],
  ['REPOSITORY_LOCKED', 409], ['OAUTH_PENDING', 409], ['MISSING_CREDENTIAL', 422], ['NOT_PRIVATE_PERSONAL', 422],
  ['WRONG_BRANCH', 422], ['AUTHENTICATION', 422], ['PERMISSION', 422], ['REPOSITORY_NOT_FOUND', 422],
  ['OAUTH_EXPIRED', 410], ['OAUTH_DENIED', 403], ['DEPLOY_PARTIAL', 207],
  ['RATE_LIMIT', 429], ['NETWORK', 502], ['BAD_RESPONSE', 502], ['STORAGE', 503],
]);

function newResponse(body, init) { return new Response(body, init); }

export function isLocalSettingsRequest(request, mutating = false) {
  const header = request.headers.get('host') ?? '';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/i.test(header)) return false;
  try {
    const host = new URL(`http://${header}`);
    if (!localHosts.has(host.hostname)) return false;
    const fetchSite = request.headers.get('sec-fetch-site');
    if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) return false;
    const raw = request.headers.get('origin');
    if (!raw) return !mutating;
    const origin = new URL(raw);
    return raw === origin.origin && ['http:', 'https:'].includes(origin.protocol) &&
      new URL(`${origin.protocol}//${header}`).origin === origin.origin;
  } catch { return false; }
}

function validAction(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const keys = Object.keys(body);
  if (['sync', 'pause', 'resume', 'oauth-start', 'oauth-poll', 'oauth-cancel', 'logout'].includes(body.action)) {
    return keys.length === 1;
  }
  if (body.action === 'connect') {
    return typeof body.deviceLabel === 'string' && typeof body.repository === 'string' &&
      keys.every(key => ['action', 'deviceLabel', 'repository', 'token'].includes(key)) &&
      (body.token === undefined || typeof body.token === 'string');
  }
  if (body.action === 'deploy') {
    return typeof body.deviceLabel === 'string' && typeof body.repository === 'string' &&
      keys.every(key => ['action', 'deviceLabel', 'repository', 'token'].includes(key)) &&
      (body.token === undefined || typeof body.token === 'string');
  }
  return false;
}

export function settingsRoutes(controller, respond = newResponse) {
  const json = (body, status = 200) => respond(JSON.stringify(body), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  } });
  const denied = (code, extra) => json({ ok: false, code, ...extra }, errorStatus.get(code) ?? 503);
  return [
    { path: '/api/dshm-token-sync/status', methods: ['GET'], requestBody: 'buffered',
      async fetch(request) {
        if (!isLocalSettingsRequest(request)) return denied('FORBIDDEN');
        try { return json({ ok: true, status: await controller.status() }); }
        catch (error) { return denied(errorCode(error)); }
      } },
    { path: '/api/dshm-token-sync/template', methods: ['GET'], requestBody: 'buffered',
      async fetch(request) {
        if (!isLocalSettingsRequest(request)) return denied('FORBIDDEN');
        try {
          return respond(await controller.templateZip(), { status: 200, headers: {
            'Content-Type': 'application/zip', 'Cache-Control': 'no-store',
            'Content-Disposition': 'attachment; filename="dshm-token-dashboard-starter.zip"',
          } });
        } catch { return denied('STORAGE'); }
      } },
    { path: '/api/dshm-token-sync/action', methods: ['POST'], requestBody: 'buffered',
      async fetch(request) {
        if (!isLocalSettingsRequest(request, true) || request.headers.get('X-DSHM-Token-Sync') !== '1') return denied('FORBIDDEN');
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '') ||
            Number(request.headers.get('content-length')) > MAX_BODY) return denied('INVALID_INPUT');
        let body;
        try {
          const raw = await request.text();
          if (Buffer.byteLength(raw) > MAX_BODY) return denied('INVALID_INPUT');
          body = JSON.parse(raw);
          if (!validAction(body)) return denied('INVALID_INPUT');
        } catch { return denied('INVALID_INPUT'); }
        try {
          const status = await controller.run(body, request.signal);
          return json({ ok: true, status });
        } catch (error) {
          const code = errorCode(error);
          return denied(code);
        }
      } },
  ];
}

export function apply(ctx, config = {}) {
  const home = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh');
  if (!isAbsolute(home)) throw new Error('DSH_HOME must be absolute');
  const folder = resolve(home, 'data', 'token-dashboard');
  const controller = createTokenSyncController({ folder, connection: ctx.connection, credentials: ctx.credentials,
    adoptExisting: config.adoptExisting === true, clientId: config.oauthClientId });
  ctx.effect(() => {
    const active = globalThis[activeHomes] ??= new Set();
    if (active.has(folder)) throw new Error('Token sync is already loaded on this Host');
    active.add(folder);
    void controller.start();
    return async () => { try { await controller.close(); } finally { active.delete(folder); } };
  });
  for (const route of settingsRoutes(controller)) ctx.connection.fetch.register(route);
}
