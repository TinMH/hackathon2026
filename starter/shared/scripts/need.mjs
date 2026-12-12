#!/usr/bin/env node
// Chạy một file của task khác nếu file đó đã có; chưa có thì báo rõ issue nào sẽ tạo nó.
// Dùng: node shared/scripts/need.mjs <Txx (#n)> <file .ts|.mjs, tính từ starter/> [đối số...]
// File .ts chạy bằng `node --import tsx`. Đối số sau file được chuyển nguyên cho file đó.
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
let [task, rel, ...args] = process.argv.slice(2);

// `npm run scenario -- s1ngularity` → scenarios/s1ngularity/run.mjs
if (rel?.includes('{name}')) {
  const name = args.shift() ?? 's1ngularity';
  rel = rel.replace('{name}', name);
}

if (!task || !rel) {
  console.error('Dùng: node shared/scripts/need.mjs <task> <file> [đối số...]');
  process.exit(2);
}

const file = path.join(root, rel);
if (!existsSync(file)) {
  console.error(`Chưa có ${rel}, xem issue ${task}.`);
  process.exit(1);
}

const nodeArgs = rel.endsWith('.ts') ? ['--import', 'tsx', file, ...args] : [file, ...args];
const child = spawn(process.execPath, nodeArgs, { stdio: 'inherit', cwd: root, env: process.env });
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
