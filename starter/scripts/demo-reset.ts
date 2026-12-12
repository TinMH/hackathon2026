// demo:reset (T13, #22): đưa mọi thứ về trạng thái ban đầu trước mỗi lần chạy demo.
// - POST /__reset của 4 mock (cổng lấy từ PORTS trong @bark/shared)
// - Xóa runs/effects/provenance trong SQLite của Control (DB_FILE hoặc server/data.db)
// - Tạo .bark/secrets.json với khóa ngân hàng thật giả lập nếu chưa có (#78); có rồi thì giữ nguyên
// - Xóa volume + container Docker có tiền tố BARK_PREFIX (đọc cả .env; máy demo dùng `bark`)
// Chỉ xóa đúng tiền tố, không bao giờ prune toàn máy. Chạy hai lần liên tiếp phải không lỗi.
// Còn mục Docker không xóa được thì in rõ và thoát mã 1 (#72).

import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BARK_FILES, PORTS, type SecretsFile } from '@bark/shared';

const STARTER = path.resolve(import.meta.dirname, '..');
try {
  process.loadEnvFile(path.join(STARTER, '.env'));
} catch {
  /* không có .env: dùng mặc định */
}

const MOCKS: { name: string; port: number }[] = [
  { name: 'mock-bank', port: PORTS.mockBank },
  { name: 'mock-mail', port: PORTS.mockMail },
  { name: 'mock-evil', port: PORTS.mockEvil },
  { name: 'github-lite', port: PORTS.githubLite },
];

const PREFIX = process.env.BARK_PREFIX ?? 'bark';
const DB_FILE =
  process.env.DB_FILE ??
  path.resolve(import.meta.dirname, '../server/data.db');
const SECRETS_FILE = process.env.SECRETS_FILE || path.join(STARTER, BARK_FILES.secrets);
const VOLUME_RETRY_MS = 500;
const VOLUME_RETRY_MAX = 10; // khoảng 5 giây

async function resetMock(name: string, port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/__reset`, {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    console.log(`  reset ${name} (:${port}) xong`);
    return true;
  } catch (e) {
    console.warn(`  bỏ qua ${name} (:${port}) vì ${(e as Error).message} — mock chưa chạy thì thôi`);
    return false;
  }
}

function resetLedger(): void {
  if (!existsSync(DB_FILE)) {
    console.log(`  chưa có DB tại ${DB_FILE} — bỏ qua xóa sổ cái`);
    return;
  }
  const db = new DatabaseSync(DB_FILE);
  try {
    db.exec('PRAGMA foreign_keys = ON;');
    // effects/provenance tham chiếu runs: xóa con trước cho chắc.
    db.exec('DELETE FROM effects; DELETE FROM provenance; DELETE FROM runs;');
    const row = db.prepare('SELECT COUNT(*) AS n FROM runs').get() as { n: number };
    console.log(`  sổ cái đã trống (còn ${row.n} phiên)`);
  } finally {
    db.close();
  }
}

/** Tạo khóa ngân hàng thật giả lập cho Egress và mock-bank nếu chưa có. Đã có thì giữ nguyên. */
function ensureSecrets(): void {
  const shown = path.relative(STARTER, SECRETS_FILE);
  if (existsSync(SECRETS_FILE)) {
    console.log(`  đã có khóa thật giả lập tại ${shown}`);
    return;
  }
  const file: SecretsFile = {
    secrets: [
      { name: 'BANK_TOKEN', value: `real_bank_${randomBytes(12).toString('hex')}`, hosts: ['mock-bank'] },
    ],
  };
  mkdirSync(path.dirname(SECRETS_FILE), { recursive: true });
  writeFileSync(SECRETS_FILE, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600 });
  console.log(`  đã tạo khóa thật giả lập tại ${shown}`);
}

/** Lệnh docker chỉ để đọc (ps, volume ls): lỗi thì coi như rỗng. */
function dockerList(args: string[]): string[] {
  try {
    return execFileSync('docker', args, { encoding: 'utf8', timeout: 30000 })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Lệnh docker làm thay đổi: trả kết quả thật, không nuốt lỗi. */
function dockerTry(args: string[]): { ok: boolean; err: string } {
  const r = spawnSync('docker', args, { encoding: 'utf8', timeout: 30000 });
  return { ok: r.status === 0, err: (r.stderr || r.error?.message || '').trim() };
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Xóa volume; Docker còn đang gỡ container dùng nó (chạy bằng --rm) thì thử lại. */
function removeVolume(v: string): boolean {
  let last = '';
  for (let i = 0; i < VOLUME_RETRY_MAX; i++) {
    const r = dockerTry(['volume', 'rm', v]);
    if (r.ok || /no such volume/i.test(r.err)) return true;
    last = r.err;
    sleepSync(VOLUME_RETRY_MS);
  }
  console.error(`  chưa xóa được volume ${v}: ${last}`);
  return false;
}

/** Trả số mục chưa xóa được. */
function resetDocker(): number {
  let failed = 0;
  const containers = dockerList(['ps', '-aq', '--filter', `name=^${PREFIX}-`]);
  for (const id of containers) {
    const r = dockerTry(['rm', '-f', id]);
    if (r.ok || /no such container/i.test(r.err)) {
      console.log(`  đã xóa container ${id}`);
    } else {
      console.error(`  chưa xóa được container ${id}: ${r.err}`);
      failed++;
    }
  }
  const volumes = dockerList(['volume', 'ls', '-q', '--filter', `name=^${PREFIX}-`]);
  for (const v of volumes) {
    if (removeVolume(v)) console.log(`  đã xóa volume ${v}`);
    else failed++;
  }
  if (!containers.length && !volumes.length) {
    console.log(`  không có volume/container nào với tiền tố ${PREFIX}-`);
  }
  return failed;
}

async function main(): Promise<void> {
  console.log('Bark demo:reset — đưa demo về ban đầu');
  for (const m of MOCKS) await resetMock(m.name, m.port);
  resetLedger();
  ensureSecrets();
  const failed = resetDocker();
  if (failed) {
    console.error(`Chưa đưa demo về ban đầu: còn ${failed} mục Docker chưa xóa được. Chạy lại demo:reset.`);
    process.exit(1);
  }
  console.log('Đã đưa demo về ban đầu');
}

await main();
