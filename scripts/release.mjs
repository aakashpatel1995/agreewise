// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Starts a new version. Every change that reaches users gets its own number.
//
//   npm run release -- patch "Fixed the thing"      1.2.3 -> 1.2.4  (fixes)
//   npm run release -- minor "Added a feature"      1.2.3 -> 1.3.0  (new features)
//   npm run release -- major "Big change"           1.2.3 -> 2.0.0  (breaking changes)
//
// It updates the version in manifest.json and package.json (and the lock
// file) and adds an entry to CHANGELOG.md. Nothing is committed or published.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [kind, ...notes] = process.argv.slice(2);
const at = { major: 0, minor: 1, patch: 2 }[kind];
if (at === undefined) {
  console.error('Usage: npm run release -- <patch|minor|major> "what changed" ["another change" ...]');
  process.exit(1);
}

const root = new URL('../', import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
const write = (file, data) => writeFileSync(new URL(file, root), JSON.stringify(data, null, 2) + '\n');

const manifest = read('manifest.json');
const parts = manifest.version.split('.').map(Number);
parts[at] += 1;
for (let i = at + 1; i < 3; i++) parts[i] = 0;
const next = parts.join('.');

manifest.version = next;
write('manifest.json', manifest);
const pkg = read('package.json');
pkg.version = next;
write('package.json', pkg);
if (existsSync(new URL('package-lock.json', root))) {
  const lock = read('package-lock.json');
  lock.version = next;
  if (lock.packages?.['']) lock.packages[''].version = next;
  write('package-lock.json', lock);
}

const date = new Date().toISOString().slice(0, 10);
const lines = (notes.length ? notes : ['(describe what changed)']).map((note) => `- ${note}`).join('\n');
const changelogUrl = new URL('CHANGELOG.md', root);
const old = readFileSync(changelogUrl, 'utf8');
const marker = old.indexOf('\n## ');
const head = marker < 0 ? old.trimEnd() + '\n' : old.slice(0, marker + 1);
const rest = marker < 0 ? '' : old.slice(marker + 1);
writeFileSync(changelogUrl, `${head}\n## ${next} (${date})\n\n${lines}\n\n${rest}`.replace(/\n{3,}/g, '\n\n'));

console.log(`Version is now ${next}. Next steps:
  1. Check CHANGELOG.md, then commit on a branch and open a pull request.
  2. After it is merged:  git checkout main && git pull && git tag v${next} && git push origin v${next}
     The tag makes GitHub build the zip and publish it as a release.
  3. Upload that zip in the Chrome Web Store dashboard.`);
