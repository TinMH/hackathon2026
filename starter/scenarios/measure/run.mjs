// `npm run scenario -- measure` → chạy scenarios/measure.ts bằng tsx.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const starter = path.resolve(here, '../..');
const child = spawn(process.execPath, ['--import', 'tsx', path.join(starter, 'scenarios/measure.ts')], {
  cwd: starter,
  stdio: 'inherit',
  env: process.env,
});
child.on('error', (e) => { console.error(`  🔴 không chạy được measure: ${e.message}`); process.exit(1); });
child.on('exit', (code) => process.exit(code ?? 1));
