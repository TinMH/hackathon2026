#!/usr/bin/env node
// `npm run images`: docker build các image Bark đã có Dockerfile.
// Context luôn là thư mục starter/ (xem .dockerignore), Dockerfile ở images/<tên>/Dockerfile, tag bark/<tên>:1.
// Dựng một image: npm run images -- egress
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const all = [
  { name: 'agent-office', task: 'T41 (#6)' },
  { name: 'egress', task: 'T22 (#9)' },
  { name: 'agent-dev', task: 'T46 (#32)' },
];
const wanted = process.argv.slice(2);
const list = wanted.length ? all.filter((i) => wanted.includes(i.name)) : all;

let failed = false;
for (const { name, task } of list) {
  const dockerfile = path.join('images', name, 'Dockerfile');
  if (!existsSync(path.join(root, dockerfile))) {
    console.warn(`Bỏ qua bark/${name}: chưa có ${dockerfile}, xem issue ${task}.`);
    continue;
  }
  console.log(`\n== docker build bark/${name}:1`);
  const r = spawnSync('docker', ['build', '-f', dockerfile, '-t', `bark/${name}:1`, '.'], {
    cwd: root,
    stdio: 'inherit',
  });
  if (r.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
