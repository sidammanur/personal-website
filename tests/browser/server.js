/** Serves site/ the way Vercel does: the headers in vercel.json, its default caching, and 404.html for anything missing. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const config = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
const root = fileURLToPath(new URL(`../../${config.outputDirectory}`, import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.webp': 'image/webp', '.glb': 'model/gltf-binary',
};

const headersFor = (path) => {
  const headers = { 'cache-control': 'public, max-age=0, must-revalidate' };
  for (const rule of config.headers) {
    if (new RegExp(`^${rule.source}$`).test(path)) for (const { key, value } of rule.headers) headers[key.toLowerCase()] = value;
  }
  return headers;
};

createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = join(root, normalize(path.endsWith('/') ? `${path}index.html` : path));
  const headers = headersFor(path);
  try {
    const body = await readFile(file);
    response.writeHead(200, { ...headers, 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404, { ...headers, 'content-type': types['.html'] }).end(await readFile(join(root, '404.html')));
  }
}).listen(4173, '127.0.0.1');
