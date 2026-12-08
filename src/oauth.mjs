import { request as httpsRequest } from 'node:https';

// Public GitHub CLI OAuth app; callers may override the client id in config.
export const CLIENT_ID = 'Iv1.b507a08c87ecfe98';
export const SCOPE = 'repo workflow read:user';
const DEVICE_URL = 'https://github.com/login/device/code';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const API_URL = 'https://api.github.com/user';
const MAX_BYTES = 64 * 1024;

export class OAuthError extends Error {
  constructor(code, message) {
    super(message ?? code);
    this.name = 'OAuthError';
    this.code = code;
  }
}

const form = fields => Object.entries(fields)
  .filter(([, value]) => value !== undefined)
  .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  .join('&');

function call(url, body, signal, timeoutMs = 20_000) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(body, 'utf8');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const done = fn => value => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      fn(value);
    };
    // This Host's default route can stall before TLS: pin GitHub to IPv4.
    const req = httpsRequest(url, {
      method: 'POST',
      family: 4,
      rejectUnauthorized: true,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': payload.byteLength,
        'User-Agent': 'DSHM-Token-Sync/0.4',
      },
    }, response => {
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          response.destroy();
          done(reject)(new OAuthError('RESPONSE_TOO_LARGE'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => {
        if (response.statusCode !== 200) {
          done(reject)(new OAuthError('HTTP', `GitHub OAuth HTTP ${response.statusCode}`));
          return;
        }
        try {
          done(resolve)(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          done(reject)(new OAuthError('BAD_RESPONSE'));
        }
      });
      response.on('error', () => done(reject)(new OAuthError('NETWORK')));
    });
    req.on('error', error => {
      if (signal?.aborted) done(reject)(new OAuthError('CANCELLED'));
      else done(reject)(new OAuthError('NETWORK', error?.message));
    });
    req.end(payload);
  });
}

export async function begin({ clientId = CLIENT_ID, scope = SCOPE, signal } = {}) {
  if (!/^[A-Za-z0-9._-]{10,64}$/.test(clientId)) throw new OAuthError('INVALID_CLIENT');
  const data = await call(DEVICE_URL, form({ client_id: clientId, scope }), signal);
  if (typeof data?.device_code !== 'string' || typeof data?.user_code !== 'string' ||
      typeof data?.verification_uri !== 'string' || !Number.isSafeInteger(data?.expires_in)) {
    throw new OAuthError('BAD_RESPONSE');
  }
  return {
    clientId,
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    expiresIn: Math.max(60, data.expires_in),
    interval: Math.max(5, Number.isSafeInteger(data.interval) ? data.interval : 5),
    startedAt: Date.now(),
  };
}

export async function poll({ clientId = CLIENT_ID, deviceCode, signal } = {}) {
  const data = await call(TOKEN_URL, form({
    client_id: clientId,
    device_code: deviceCode,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  }), signal);
  if (typeof data?.access_token === 'string') {
    return { status: 'ok', token: data.access_token, scope: String(data.scope ?? '') };
  }
  if (data?.error === 'authorization_pending') return { status: 'pending' };
  if (data?.error === 'slow_down') return { status: 'slow', interval: 10 };
  if (data?.error === 'expired_token') throw new OAuthError('EXPIRED');
  if (data?.error === 'access_denied') throw new OAuthError('DENIED');
  throw new OAuthError('BAD_RESPONSE');
}

/** Read the signed-in account so the UI can prove which identity authorized. */
export async function account(token, signal) {
  return new Promise(resolve => {
    const req = httpsRequest(API_URL, {
      method: 'GET', family: 4, rejectUnauthorized: true, signal,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'DSHM-Token-Sync/0.4',
      },
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        if (response.statusCode !== 200) { resolve(null); return; }
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve(typeof data?.login === 'string' ? { login: data.login } : null);
        } catch { resolve(null); }
      });
      response.on('error', () => resolve(null));
    });
    req.on('error', () => resolve(null));
    req.end();
  });
}

export const isOAuthToken = value =>
  typeof value === 'string' && /^(?:gho|ghu)_[A-Za-z0-9]{20,255}$/.test(value);
