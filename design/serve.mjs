// A plain static server for the built folder, under a sub-path, so the checks also prove the
// build works away from the site root. Shared by the scripts in design/ that serve the build,
// and by run-file.mjs, which takes the repo's root from it.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const dist = join(root, 'dist');
export const SUB_PATH = '/demo/quote-to-cash/';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/**
 * Starts the server on a free port; resolves to { server, origin, base }. `subPath` is where
 * the built folder is mounted: a path that starts and ends with a slash, `/` for the root.
 * `compress` gzips text files for a browser that asks, as a production host would. `folder`
 * is the built folder to serve, `dist` unless another build is checked.
 */
export async function serve({ subPath = SUB_PATH, compress = false, folder = dist } = {}) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(subPath)) {
      response.writeHead(404).end('Not under the sub-path');
      return;
    }
    let path = decodeURIComponent(url.pathname.slice(subPath.length)) || 'index.html';
    const file = normalize(join(folder, path));
    if (!file.startsWith(normalize(folder))) {
      response.writeHead(403).end();
      return;
    }
    try {
      if ((await stat(file)).isDirectory()) path = join(path, 'index.html');
      const body = await readFile(file);
      const type = TYPES[extname(file)] ?? 'application/octet-stream';
      const gzip = compress && /text|svg/.test(type) && /gzip/.test(request.headers['accept-encoding'] ?? '');
      response.writeHead(200, { 'content-type': type, ...(gzip ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}) });
      response.end(gzip ? gzipSync(body) : body);
    } catch {
      response.writeHead(404).end('Not found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { server, origin, base: origin + subPath };
}
