// Fails the build when an inline script in the built pages is not allowed by
// the CSP in vercel.json. Editing the Google Analytics snippet in index.html
// changes its hash; without this check that silently breaks analytics once the
// policy is enforced.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
const headers = Object.assign({}, ...config.routes.map((route) => route.headers || {}));
const policy = headers['Content-Security-Policy'] || headers['Content-Security-Policy-Report-Only'];
if (!policy) process.exit(0);

const scriptSrc = policy.split(';').map((part) => part.trim()).find((part) => part.startsWith('script-src ')) || '';

const htmlFiles = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith('.html') ? [path] : [];
  });

const missing = new Map();
for (const file of htmlFiles('dist')) {
  const html = readFileSync(file, 'utf8');
  for (const [, attributes, body] of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/type=["'](application\/(ld\+)?json)["']/.test(attributes) || !body.trim()) continue;
    const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
    if (!scriptSrc.includes(hash)) missing.set(hash, file);
  }
}

if (missing.size) {
  for (const [hash, file] of missing) console.error(`CSP: inline script in ${file} needs ${hash} in script-src`);
  process.exit(1);
}
console.log('CSP: every inline script is allowed by script-src');
