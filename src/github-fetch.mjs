import { request as httpsRequest } from 'node:https';

const MAX = 3 * 1024 * 1024;

/**
 * GitHub over Node HTTPS: IPv4 pinned, certificate checked, redirects refused.
 * Returns a fetch-shaped response so the API client stays transport-agnostic.
 */
export async function fetchGitHub(url, { method, headers, body, signal }) {
  const endpoint = new URL(url);
  if (endpoint.origin !== 'https://api.github.com' || endpoint.username || endpoint.password) {
    throw new Error('Unexpected GitHub origin');
  }
  signal?.throwIfAborted();
  const wire = { 'User-Agent': 'DSHM-Token-Sync/0.4', ...headers };
  if (body !== undefined) wire['Content-Length'] = Buffer.byteLength(body);
  return new Promise((resolve, reject) => {
    const req = httpsRequest(endpoint, {
      method, headers: wire, signal, family: 4, rejectUnauthorized: true,
    }, response => {
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > MAX) { response.destroy(); reject(new Error('GitHub response too large')); return; }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({
        status: response.statusCode,
        redirected: false,
        headers: { get: name => response.headers[name.toLowerCase()] ?? null },
        async json() { return JSON.parse(Buffer.concat(chunks).toString('utf8')); },
      }));
      response.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}
