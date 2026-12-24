import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setAddress } from '../../tools/set-address.js';

const project = fileURLToPath(new URL('../..', import.meta.url));
const currentAddress = () => readFileSync(join(project, 'site/index.html'), 'utf8').match(/rel="canonical" href="([^"]+)"/)[1];

test('one command changes the address everywhere, and back again', () => {
  const copy = mkdtempSync(join(tmpdir(), 'address-'));
  try {
    cpSync(join(project, 'site'), join(copy, 'site'), { recursive: true });
    cpSync(join(project, 'README.md'), join(copy, 'README.md'));
    const read = () => readdirSync(copy, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.(html|xml|txt|md|js|css)$/.test(entry.name))
      .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8')).join('');
    const before = read();
    const old = currentAddress();
    assert.deepEqual(setAddress(copy, 'https://example.com'), ['site/index.html', 'site/sitemap.xml', 'site/robots.txt', 'README.md']);
    assert.ok(!read().includes(new URL(old).host));
    assert.equal(read().split('https://example.com/').length, before.split(old).length);
    setAddress(copy, old);
    assert.equal(read(), before);
  } finally {
    rmSync(copy, { recursive: true });
  }
});

test('an address with a path, or without https, is refused', () => {
  for (const bad of ['http://example.com', 'https://example.com/blog', 'example.com', '']) assert.throws(() => setAddress(project, bad));
});
