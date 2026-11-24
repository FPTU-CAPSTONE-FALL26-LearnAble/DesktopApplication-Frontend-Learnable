// Fails if development-only trust material, or the development HTTP allowance, is present in a built or packaged application.
// Usage: node scripts/verify-package-trust.mjs [path ...]  (default: out/main, packaged app.asar)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const targets = process.argv.length > 2 ? process.argv.slice(2) : [path.join(root, 'out/main'), path.join(root, 'release/win-unpacked/resources/app.asar')];
const demoKeys = ['src/main/test-keys/policy.public.pem', 'src/main/test-keys/staff.public.pem'].map(file => fs.readFileSync(path.join(root, file), 'utf8').replace(/-----[^-]+-----|\s+/g, ''));
const markers = ['staff-development-only', '"development-only"', 'development-http-only', ...demoKeys];

function* files(target) {
  const stat = fs.statSync(target);
  if (stat.isFile()) return yield target;
  for (const entry of fs.readdirSync(target)) yield* files(path.join(target, entry));
}

let failed = false;
for (const target of targets) {
  if (!fs.existsSync(target)) { console.log(`SKIP ${path.relative(root, target)} (not built)`); continue; }
  let scanned = 0;
  for (const file of files(target)) {
    const text = fs.readFileSync(file).toString('latin1').replace(/\n|\s+/g, '');
    scanned++;
    for (const marker of markers) {
      if (text.includes(marker.replace(/\s+/g, ''))) { console.error(`FAIL ${path.relative(root, file)} contains development trust material or the development HTTP allowance`); failed = true; }
    }
  }
  console.log(`${failed ? 'FAIL' : 'PASS'} ${path.relative(root, target)} (${scanned} file(s) scanned)`);
}
process.exit(failed ? 1 : 0);
