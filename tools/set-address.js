/** Changes the site's address everywhere it's written: npm run address -- https://example.com */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const FILES = ['site/index.html', 'site/sitemap.xml', 'site/robots.txt', 'README.md', 'docs/BRIEF.md'];

/** @param {string} folder the project's folder @param {string} address @returns {string[]} what changed */
export function setAddress(folder, address) {
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username) {
    throw new Error('Give an https address with nothing after the domain, like https://example.com');
  }
  const page = readFileSync(join(folder, 'site/index.html'), 'utf8');
  const current = page.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  if (!current) throw new Error('site/index.html has no canonical link to read the current address from');
  return FILES.filter((name) => {
    const file = join(folder, name);
    if (!existsSync(file)) return false;
    const before = readFileSync(file, 'utf8');
    const after = before.replaceAll(current, url.href);
    if (after !== before) writeFileSync(file, after);
    return after !== before;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const changed = setAddress(resolve(import.meta.dirname, '..'), process.argv[2] ?? '');
    console.log(changed.length ? `Changed: ${changed.join(', ')}` : 'Nothing to change.');
  } catch (error) {
    console.error(/** @type {any} */ (error).code === 'ERR_INVALID_URL' ? 'Usage: npm run address -- https://example.com' : /** @type {Error} */ (error).message);
    process.exitCode = 1;
  }
}
