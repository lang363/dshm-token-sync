import { request as httpsRequest } from 'node:https';

// GitHub OAuth Device Flow. The client id is a public identifier, not a secret.
// Default is the public GitHub CLI OAuth app; a user may replace it with their own app.
export const DEFAULT_CLIENT_ID = 'Iv1.b507a08c87ecfe98';
export const DEFAULT_SCOPE = 'repo workflow read:user';
const DEVICE_CODE_URL = 'https://github.com/login/device/code';
const ACCESS_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const MAX_BYTES = 64 * 1024;

export class OAuthError extends Error {
  constructor(code, message, details = {}) {
    super(message ?? code);
    this.name = 'OAuthError';
    this.code = code;
    Object.assign(this, details);
  }
}

function encodeBody(fields) {
  return Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
}

function requestJson(url, body, signal, timeoutMs = 20_000) {
  return new Promise((resolve, reject) => {
    const endpoint = new URL(url);
    if (endpoint.origin !== 'https://github.com') reject(new OAuthError('INVALID_ORIGIN'));
    const payload = Buffer.from(body, 'utf8');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    // This Host's default route can stall before TLS; pin the GitHub API to IPv4.
    const req = httpsRequest(endpoint, {
      method: 'POST',
      family: 4,
      rejectUnauthorized: true,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': payload.byteLength,
        'User-Agent': 'DSHM-Token-Sync/0.3',
      },
    }, response => {
      const chunks = [];
      let length = 0;
      response.on('data', chunk => {
        length += chunk.length;
        if (length > MAX_BYTES) {
          reject(new OAuthError('RESPONSE_TOO_LARGE'));
          response.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        if (response.statusCode !== 200) {
          reject(new OAuthError('HTTP_ERROR', `GitHub OAuth 返回 HTTP ${response.statusCode}`, { status: response.statusCode }));
          return;
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          reject(new OAuthError('BAD_RESPONSE'));
        }
      });
      response.on('error', () => reject(new OAuthError('NETWORK')));
    });
    req.on('error', error => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) reject(new OAuthError('CANCELLED'));
      else reject(new OAuthError('NETWORK', error?.message));
    });
    req.end(payload);
  });
}

function validDeviceResponse(data) {
  return data && typeof data.device_code === 'string' && data.device_code.length >= 10 &&
    typeof data.user_code === 'string' && /^[A-Z0-9-]{4,16}$/.test(data.user_code) &&
    typeof data.verification_uri === 'string' && data.verification_uri.startsWith('https://github.com/') &&
    Number.isSafeInteger(data.expires_in) && data.expires_in > 0 &&
    Number.isSafeInteger(data.interval) && data.interval >= 1;
}

/** Start a device authorization. Returns the code the user must enter at GitHub. */
export async function startDeviceFlow({ clientId = DEFAULT_CLIENT_ID, scope = DEFAULT_SCOPE, signal, requestImpl = requestJson } = {}) {
  if (typeof clientId !== 'string' || !/^[A-Za-z0-9._-]{10,64}$/.test(clientId)) throw new OAuthError('INVALID_CLIENT_ID');
  const data = await requestImpl(DEVICE_CODE_URL, encodeBody({ client_id: clientId, scope }), signal);
  if (!validDeviceResponse(data)) throw new OAuthError('BAD_RESPONSE');
  return {
    clientId,
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    expiresIn: data.expires_in,
    interval: Math.max(5, data.interval),
    startedAt: Date.now(),
  };
}

/**
 * Poll once for a device token. Never loops here: the UI owns pacing so the Host
 * can cancel cleanly and report progress.
 * @returns {{status:'pending'|'slow_down'|'success', token?:string, scope?:string, interval?:number}}
 */
export async function pollDeviceFlow({ clientId = DEFAULT_CLIENT_ID, deviceCode, signal, requestImpl = requestJson } = {}) {
  if (typeof deviceCode !== 'string' || deviceCode.length < 10) throw new OAuthError('INVALID_DEVICE_CODE');
  const data = await requestImpl(ACCESS_TOKEN_URL, encodeBody({
    client_id: clientId,
    device_code: deviceCode,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  }), signal);
  if (typeof data?.access_token === 'string' && data.access_token.length > 10) {
    return { status: 'success', token: data.access_token, scope: typeof data.scope === 'string' ? data.scope : '' };
  }
  if (data?.error === 'authorization_pending') return { status: 'pending' };
  if (data?.error === 'slow_down') return { status: 'slow_down', interval: 10 };
  if (data?.error === 'expired_token') throw new OAuthError('EXPIRED');
  if (data?.error === 'access_denied') throw new OAuthError('ACCESS_DENIED');
  throw new OAuthError('BAD_RESPONSE');
}

export function hasWorkflowScope(scope) {
  return typeof scope === 'string' && scope.split(/[\s,]+/).includes('workflow');
}

/** Read the authorized account so a deployment can name its own repository. */
export async function fetchAccount(token, signal, requestImpl = httpsRequest) {
  return new Promise((resolve, reject) => {
    const req = requestImpl('https://api.github.com/user', {
      method: 'GET', family: 4, rejectUnauthorized: true, signal,
      headers: {
        Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'DSHM-Token-Sync/0.3',
      },
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        if (response.statusCode !== 200) { resolve(null); return; }
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve(typeof data?.login === 'string' ? { login: data.login, name: data.name ?? null } : null);
        } catch { resolve(null); }
      });
      response.on('error', () => resolve(null));
    });
    req.on('error', error => signal?.aborted ? reject(new OAuthError('CANCELLED')) : resolve(null));
    req.end();
  });
}

/** Both OAuth device tokens and fine-grained PATs can drive the same uploader. */
export function isOAuthToken(value) {
  return typeof value === 'string' && /^(?:gho|ghu)_[A-Za-z0-9]{20,255}$/.test(value);
}
