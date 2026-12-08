const API = 'https://api.github.com';
const LIMIT = 1024 * 1024;
const TIMEOUT = 20_000;

export class GitHubError extends Error {
  constructor(code, status, retryAfterMs) {
    super(code);
    this.name = 'GitHubError';
    this.code = code;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

const fail = (code, status, retryAfterMs) => new GitHubError(code, status, retryAfterMs);

function validBranch(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 255
    && value !== '@' && value !== 'HEAD' && !value.startsWith('-') && !value.startsWith('refs/')
    && !/^[0-9a-f]{40}$/i.test(value) && !value.endsWith('.') && !value.includes('..')
    && !value.includes('@{') && !/[\u0000-\u0020\u007f~^:?*[\\]/u.test(value)
    && value.split('/').every(part => part && !part.startsWith('.') && !part.endsWith('.lock'));
}

export function createGitHub({ owner, repo, token, fetch }) {
  if (typeof owner !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner)
      || typeof repo !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(repo)
      || repo === '.' || repo === '..'
      || typeof token !== 'string' || !/^[\x21-\x7e]+$/.test(token)) {
    throw fail('INVALID_CONFIG');
  }
  const root = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  async function request(url, { method = 'GET', signal, body, allow404 = false } = {}) {
    if (signal?.aborted) throw fail('CANCELLED');
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, TIMEOUT);
    let response;
    try {
      response = await fetch(url, {
        method,
        redirect: 'manual',
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (signal?.aborted) throw fail('CANCELLED');
      const status = response.status;
      if (response.redirected || (status >= 300 && status < 400)) throw fail('REDIRECT', status);
      if (status === 200 || status === 201) {
        try { return await response.json(); } catch { throw fail('BAD_RESPONSE', status); }
      }
      if (status === 404 && allow404) return null;
      if (status === 401) throw fail('AUTHENTICATION', status);
      if (status === 403) throw fail('PERMISSION', status);
      if (status === 409) throw fail('CONFLICT', status, 2_000);
      if (status === 422) throw fail('VALIDATION', status);
      if (status === 429) throw fail('RATE_LIMIT', status, 60_000);
      if (status >= 500) throw fail('UPSTREAM', status, 30_000);
      throw fail('HTTP', status);
    } catch (error) {
      if (signal?.aborted) throw fail('CANCELLED');
      if (error instanceof GitHubError) throw error;
      throw fail('NETWORK');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      try { if (!response?.bodyUsed) response?.body?.cancel?.()?.catch(() => {}); } catch {}
    }
  }

  return {
    async repo({ signal } = {}) {
      return request(root, { signal, allow404: true });
    },
    async createRepo({ signal, description = 'Private DSHM usage dashboard' } = {}) {
      return request(`${API}/user/repos`, {
        method: 'POST', signal, body: { name: repo, description, private: true, auto_init: true },
      });
    },
    async branch(name = 'main', { signal } = {}) {
      if (!validBranch(name)) throw fail('BAD_BRANCH');
      const data = await request(`${root}/git/ref/heads/${encodeURIComponent(name)}`, { signal, allow404: true });
      return data?.object?.sha ?? null;
    },
    async file({ path, content, message, branch = 'main', signal } = {}) {
      const encoded = path.split('/').map(encodeURIComponent).join('/');
      const existing = await request(`${root}/contents/${encoded}?ref=${encodeURIComponent(branch)}`,
        { signal, allow404: true });
      const sha = existing?.type === 'file' ? existing.sha : undefined;
      return request(`${root}/contents/${encoded}`, {
        method: 'PUT', signal,
        body: { message, branch, content: Buffer.from(content, 'utf8').toString('base64'), ...(sha ? { sha } : {}) },
      });
    },
    async trigger({ workflow = 'dashboard.yml', branch = 'main', signal } = {}) {
      return request(`${root}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, {
        method: 'POST', signal, body: { ref: branch },
      });
    },
    async list({ path = '', signal } = {}) {
      const encoded = path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
      return request(`${root}/contents${encoded ? `/${encoded}` : ''}`, { signal, allow404: true });
    },
    async read({ path, branch = 'main', signal } = {}) {
      const encoded = path.split('/').map(encodeURIComponent).join('/');
      return request(`${root}/contents/${encoded}?ref=${encodeURIComponent(branch)}`, { signal, allow404: true });
    },
  };
}

export const LIMITS = Object.freeze({ MAX_BYTES: LIMIT });
