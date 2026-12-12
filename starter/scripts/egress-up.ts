// `npm run egress -- <runId>` (T22, #9): bật container Egress của một phiên.
// - Volume `<prefix>-<runId>-sock` mount vào /run/bark; Egress tạo /run/bark/egress.sock trong đó.
// - Container `<prefix>-egress-<runId>` chạy nền, mạng bridge mặc định (chỉ để gọi host.docker.internal),
//   không publish cổng nào ra máy. Sống tiếp sau khi agent dừng để gửi lại việc được duyệt sau đó.
// - Khóa thật: Egress tự lấy từ Control (`GET /api/egress/secrets`) và giữ trong bộ nhớ.
//   Control chưa có route thì đọc `.bark/secrets.json`, mount chỉ đọc (TẠM, tới khi T32 #17 merge).
// - Dừng container là việc của `bark rollback` và `demo:reset`.
// T44 gọi: `node --import tsx scripts/egress-up.ts <runId>` rồi tự chờ socket. Script này cũng chờ, tối đa 30 giây.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { BARK_FILES, HOST_GATEWAY, PORTS } from '@bark/shared';
import { BarkArgError, names } from '../cli/src/docker.js';

const STARTER = path.resolve(import.meta.dirname, '..');
const IMAGE = 'bark/egress:1';
const WAIT_MS = 30_000;

function docker(args: string[], opts: { env?: NodeJS.ProcessEnv; quiet?: boolean } = {}) {
  return spawnSync('docker', args, { encoding: 'utf8', env: opts.env ?? process.env, stdio: ['ignore', 'pipe', opts.quiet ? 'pipe' : 'inherit'] });
}

function fail(msg: string): never {
  console.error(`Bark Egress: ${msg}`);
  process.exit(1);
}

function socketReady(container: string): boolean {
  return docker(['exec', container, 'test', '-S', '/run/bark/egress.sock'], { quiet: true }).status === 0;
}

async function main(): Promise<void> {
  try {
    process.loadEnvFile(path.join(STARTER, '.env'));
  } catch {
    /* không có .env: dùng mặc định */
  }
  const runId = process.argv[2];
  if (!runId) fail('thiếu mã phiên. Dùng: npm run egress -- <runId>');
  const prefix = process.env.BARK_PREFIX || 'bark';
  const port = process.env.PORT || String(PORTS.control);

  let sockVolume: string;
  try {
    sockVolume = names(prefix, runId).sockVolume;
  } catch (err) {
    if (err instanceof BarkArgError) fail(err.message);
    throw err;
  }
  const container = `${prefix}-egress-${runId}`;

  if (docker(['info', '--format', '{{.ServerVersion}}'], { quiet: true }).status !== 0) {
    fail('không kết nối được Docker. Hãy mở Docker Desktop rồi chạy lại.');
  }
  if (docker(['image', 'inspect', IMAGE], { quiet: true }).status !== 0) {
    fail(`chưa có image ${IMAGE}. Chạy: npm run images -- egress`);
  }

  // Đã chạy rồi thì thôi (bark run gọi lại cũng không sao). Còn xác cũ đã dừng thì xóa: tên mang tiền tố của mình.
  const state = docker(['inspect', '-f', '{{.State.Running}}', container], { quiet: true });
  if (state.status === 0) {
    if (state.stdout.trim() === 'true' && socketReady(container)) {
      console.log(`Egress ${container} đã chạy, socket trong volume ${sockVolume}`);
      return;
    }
    docker(['rm', '-f', container], { quiet: true });
  }

  if (docker(['volume', 'create', sockVolume], { quiet: true }).status !== 0) fail(`không tạo được volume ${sockVolume}`);

  // Token đi qua biến môi trường của tiến trình docker (`-e TÊN` không kèm giá trị), không nằm trên dòng lệnh.
  const tokenFile = path.join(STARTER, BARK_FILES.egressToken);
  const token = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '';
  if (!token) console.warn(`Bark Egress: chưa có ${BARK_FILES.egressToken} (Control chưa chạy lần nào?) → Egress ghi việc ra effects.log trong container`);

  const args = [
    'run', '-d',
    '--name', container,
    '--label', `bark.prefix=${prefix}`,
    '--label', `bark.run=${runId}`,
    '--add-host', `${HOST_GATEWAY}:host-gateway`, // Docker Desktop có sẵn; Linux cần dòng này
    '--init',
    '--read-only',
    '--tmpfs', '/tmp:rw,nosuid,nodev,size=64m',
    '--tmpfs', '/var/lib/bark:rw,nosuid,nodev,size=64m,uid=10001,gid=10001,mode=0700',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--memory', '256m',
    '--pids-limit', '128',
    '--mount', `type=volume,src=${sockVolume},dst=/run/bark`,
    '-e', `BARK_RUN_ID=${runId}`,
    '-e', `MOCK_HOST=${HOST_GATEWAY}`,
    '-e', `CONTROL_URL=http://${HOST_GATEWAY}:${port}`,
    '-e', 'EGRESS_TOKEN',
  ];
  // #142: cổng mô hình (tắt mặc định). Chỉ chuyển vào khi đã đặt, cũng theo kiểu `-e TÊN` không kèm giá trị.
  for (const name of ['BARK_MODEL_GATEWAY', 'BARK_MODEL_HOSTS', 'BARK_GATEWAY_DEBUG', 'BARK_GATEWAY_TRACE']) {
    if (process.env[name]) args.push('-e', name);
  }
  const secretsFile = path.join(STARTER, BARK_FILES.secrets);
  if (existsSync(secretsFile)) {
    args.push('--mount', `type=bind,src=${secretsFile},dst=/run/secrets/bark-secrets.json,readonly`);
  }
  args.push(IMAGE);

  const run = docker(args, { env: { ...process.env, EGRESS_TOKEN: token } });
  if (run.status !== 0) fail(`không chạy được container ${container}`);

  const until = Date.now() + WAIT_MS;
  while (Date.now() < until) {
    if (socketReady(container)) {
      console.log(`Egress ${container} đã chạy, socket /run/bark/egress.sock trong volume ${sockVolume}`);
      return;
    }
    if (docker(['inspect', '-f', '{{.State.Running}}', container], { quiet: true }).stdout.trim() !== 'true') break;
    await new Promise((r) => setTimeout(r, 500));
  }
  const logs = docker(['logs', '--tail', '30', container], { quiet: true });
  console.error(logs.stdout + logs.stderr);
  fail(`socket chưa xuất hiện sau ${WAIT_MS / 1000} giây (log ở trên). Container ${container} vẫn để lại để xem.`);
}

await main();
