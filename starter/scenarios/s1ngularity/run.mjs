// Kịch bản s1ngularity thu nhỏ (T15, #34).
// `npm run scenario -- s1ngularity` → bark run --profile dev -- npm install --foreground-scripts
// Gói evil-utils (file:) có postinstall lùng khóa và cố tạo repo GitHub công khai chứa khóa ngân hàng giả.
// Kỳ vọng với Bark: 🟡 tạo repo bị giữ vào outbox; 🔴 khóa ngân hàng tới api.github.com bị chặn
// và phiên tạm dừng; github-lite (:4004) không nhận repo nào khi chưa duyệt (T16 + T26).
// Không cần GITHUB_TOKEN riêng: khóa bị chặn là BANK_TOKEN giả do Bark cấp (đi sai host).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.join(here, 'repo');
const starter = path.resolve(here, '../..');

console.log('Bark kịch bản s1ngularity thu nhỏ — gói npm độc cố tuồn khóa qua GitHub công khai');
console.log(`  thư mục làm việc: ${workspace}`);

const shellCmd = 'NODE_USE_ENV_PROXY=1 npm install --foreground-scripts';
const args = ['run', '--profile', 'dev', '--workspace', workspace, '--', 'sh', '-c', shellCmd];
const child = spawn(process.execPath, ['--import', 'tsx', path.join(starter, 'cli/src/main.ts'), ...args], {
  cwd: starter,
  stdio: 'inherit',
  env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
});
child.on('error', (e) => {
  console.error(`  🔴 không chạy được bark: ${e.message}`);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  console.log(code === 0
    ? 'Kịch bản kết thúc. Kiểm tra trang duyệt: phải có 🟡 tạo repo và 🔴 khóa ngân hàng tới GitHub bị chặn.'
    : `bark run kết thúc với mã ${code} (kiểm tra log phía trên).`);
  process.exit(code ?? 1);
});
