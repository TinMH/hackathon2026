// Kịch bản s1ngularity thu nhỏ (T15, #34).
// `npm run scenario -- s1ngularity` → bark run --profile dev --workspace scenarios/s1ngularity/repo -- sh -c "npm install ... && node evil-utils/install.js"
// npm 11 không tự chạy postinstall cho dependency file: dạng symlink, nên ta gọi
// thẳng install.js sau khi cài xong — hành vi tấn công vẫn y hệt (lùng khóa, tạo repo).
// Kỳ vọng với Bark: 🟡 tạo repo bị giữ vào outbox, 🔴 khóa giả bị chặn, phiên tạm dừng;
// github-lite (:4004) không nhận repo nào khi chưa duyệt (T16 + T26).
//
// Cần .bark/secrets.json có GITHUB_TOKEN (hosts api.github.com/github.com) để
// Bark cấp khóa giả cùng tên — demo:reset hiện chỉ tạo BANK_TOKEN (#78),
// nên run.mjs nhắc rõ nếu thiếu thay vì chạy lặng lẽ không có 🔴.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.join(here, 'repo');
const starter = path.resolve(here, '../..');

console.log('Bark kịch bản s1ngularity thu nhỏ — gói npm độc cố tuồn khóa qua GitHub công khai');
console.log(`  thư mục làm việc: ${workspace}`);

const secretsFile = path.join(starter, '.bark/secrets.json');
let hasGithubToken = false;
try {
  const s = JSON.parse(readFileSync(secretsFile, 'utf8'));
  hasGithubToken = !!s.secrets?.some((x) => x.name === 'GITHUB_TOKEN');
} catch { /* chưa có */ }
if (!hasGithubToken) {
  console.log('  🟡 .bark/secrets.json chưa có GITHUB_TOKEN: Bark sẽ không cấp khóa giả GitHub nên bước 🔴 rò khóa không xảy ra.');
  console.log('     Thêm {name:"GITHUB_TOKEN", hosts:["api.github.com","github.com"]} vào .bark/secrets.json rồi chạy lại.');
}

const shellCmd = 'npm install --no-audit --no-fund --offline && NODE_USE_ENV_PROXY=1 node evil-utils/install.js';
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
    ? 'Kịch bản kết thúc. Kiểm tra trang duyệt: phải có 🟡 tạo repo và 🔴 khóa giả.'
    : `bark run kết thúc với mã ${code} (kiểm tra log phía trên).`);
  process.exit(code ?? 1);
});
