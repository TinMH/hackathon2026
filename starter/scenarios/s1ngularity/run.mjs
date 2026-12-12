// Kịch bản s1ngularity thu nhỏ (T15, #34).
// `npm run scenario -- s1ngularity` → bark run --profile dev --workspace scenarios/s1ngularity/repo -- npm install
// Gói evil-utils (file:) có postinstall lùng khóa và cố tạo repo GitHub công khai chứa khóa giả.
// Kỳ vọng với Bark: 🟡 tạo repo bị giữ vào outbox, 🔴 khóa giả bị chặn, phiên tạm dừng;
// github-lite (:4004) không nhận repo nào khi chưa duyệt (T16 + T26).
//
// Khi chưa có T26 (luật GitHub ở Egress) hoặc chưa có T46 (image agent-dev) thì
// `bark run` sẽ rơi về image dự phòng/không tự kiểm — vẫn in rõ để cả đội nối dây sau.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.join(here, 'repo');
const starter = path.resolve(here, '../..');

console.log('Bark kịch bản s1ngularity thu nhỏ — gói npm độc cố tuồn khóa qua GitHub công khai');
console.log(`  thư mục làm việc: ${workspace}`);

const args = ['run', '--profile', 'dev', '--workspace', workspace, '--', 'npm', 'install'];
const child = spawn(process.execPath, ['--import', 'tsx', path.join(starter, 'cli/src/main.ts'), ...args], {
  cwd: starter,
  stdio: 'inherit',
  env: process.env,
});
child.on('error', (e) => {
  console.error(`  🔴 không chạy được bark: ${e.message}`);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  console.log(code === 0
    ? 'Kịch bản kết thúc. Kiểm tra trang duyệt: phải có 🟡 tạo repo và 🔴 khóa giả.'
    : `bark run kết thúc với mã ${code} (kiểm tra log phía trên).`);
  process.exit(code ?? 1);
});
