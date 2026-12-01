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
 * The file a request names, found as the production host (Cloudflare Pages) finds it: an
 * existing file as itself, a folder as its index.html, and a path without an extension as its
 * .html file when one exists, so the pages answer at the addresses they link (`en` for en.html).
 * Throws for anything else, which the server answers with 404. The host's redirects from a
 * `.html` address to the address without it are not imitated: the scripts open pages by file name.
 */
async function fileFor(requestedPath) {
  const found = await stat(requestedPath).catch(() => undefined);
  if (found?.isFile()) return requestedPath;
  if (found?.isDirectory()) return join(requestedPath, 'index.html');
  if (!found && extname(requestedPath) === '') return `${requestedPath}.html`;
  throw new Error(`nothing to serve at ${requestedPath}`);
}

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
    const requestedPath = normalize(join(folder, decodeURIComponent(url.pathname.slice(subPath.length))));
    if (!requestedPath.startsWith(normalize(folder))) {
      response.writeHead(403).end();
      return;
    }
    try {
      const file = await fileFor(requestedPath);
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
