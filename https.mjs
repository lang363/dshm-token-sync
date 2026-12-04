import { Buffer } from 'node:buffer';
import { request as httpsRequest } from 'node:https';

// Use Node HTTPS rather than its WebAssembly-dependent global fetch on DSHM.
// This adapter does not follow redirects, decompress, or use unauthenticated TLS.
export function createHttpsFetch(request = httpsRequest, maxBytes = 3 * 1024 * 1024) {
  return async function fetchGitHub(url, { method, headers, body, signal }) {
    const endpoint = new URL(url);
    if (endpoint.origin !== 'https://api.github.com' || endpoint.username || endpoint.password) {
      throw new Error('Unexpected GitHub API origin');
    }
    signal?.throwIfAborted();
    const wireHeaders = { 'User-Agent': 'DSH-Token-Dashboard/0.1', ...headers };
    if (body !== undefined) wireHeaders['Content-Length'] = Buffer.byteLength(body);
    return new Promise((resolve, reject) => {
      // Use GitHub's DNS-resolved IPv4 route: this Host's default route can stall before TLS.
      // Scope this choice to the GitHub API adapter; leave global networking untouched.
      const req = request(endpoint, { method, headers: wireHeaders, signal, family: 4, rejectUnauthorized: true }, response => {
        // Keep transport/stream errors under the uploader's sanitizing catch.
        response.on('error', reject);
        const chunks = [];
        let length = 0;
        response.on('data', chunk => {
          if (length > maxBytes) return;
          const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          length += bytes.length;
          if (length > maxBytes) {
            reject(new Error('GitHub response exceeded its size limit'));
            response.destroy();
            return;
          }
          chunks.push(bytes);
        });
        response.on('end', () => {
          resolve({
            status: response.statusCode,
            headers: {
              get(name) {
                const value = response.headers[name.toLowerCase()];
                return Array.isArray(value) ? value.join(', ') : value ?? null;
              },
            },
            async json() { return JSON.parse(Buffer.concat(chunks, length).toString('utf8')); },
          });
        });
      });
      req.on('error', reject);
      req.end(body);
    });
  };
}

export const fetchGitHub = createHttpsFetch();
