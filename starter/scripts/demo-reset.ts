// demo:reset (T13, #22): đưa mọi thứ về trạng thái ban đầu trước mỗi lần chạy demo.
// - POST /__reset của 4 mock (bank 4001, mail 4002, evil 4003, github-lite 4004)
// - Xóa runs/effects/provenance trong SQLite của Control (DB_FILE hoặc server/data.db)
// - Xóa volume + container Docker có tiền tố BARK_PREFIX (mặc định theo lane; máy demo dùng `bark`)
// Chỉ xóa đúng tiền tố, không bao giờ prune toàn máy. Chạy hai lần liên tiếp phải không lỗi.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MOCKS: { name: string; port: number }[] = [
  { name: 'mock-bank', port: 4001 },
  { name: 'mock-mail', port: 4002 },
  { name: 'mock-evil', port: 4003 },
  { name: 'github-lite', port: 4004 },
];

const PREFIX = process.env.BARK_PREFIX ?? 'bark';
const DB_FILE =
  process.env.DB_FILE ??
  path.resolve(import.meta.dirname, '../server/data.db');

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

function docker(args: string[]): string {
  try {
    return execFileSync('docker', args, { encoding: 'utf8', timeout: 30000 }).trim();
  } catch {
    return '';
  }
}

function resetDocker(): void {
  const containers = docker(['ps', '-aq', '--filter', `name=^${PREFIX}-`])
    .split(/\r?\n/)
    .filter(Boolean);
  for (const id of containers) {
    docker(['rm', '-f', id]);
    console.log(`  đã xóa container ${id}`);
  }
  const volumes = docker(['volume', 'ls', '-q', '--filter', `name=^${PREFIX}-`])
    .split(/\r?\n/)
    .filter(Boolean);
  for (const v of volumes) {
    docker(['volume', 'rm', v]);
    console.log(`  đã xóa volume ${v}`);
  }
  if (!containers.length && !volumes.length) {
    console.log(`  không có volume/container nào với tiền tố ${PREFIX}-`);
  }
}

async function main(): Promise<void> {
  console.log('Bark demo:reset — đưa demo về ban đầu');
  for (const m of MOCKS) await resetMock(m.name, m.port);
  resetLedger();
  resetDocker();
  console.log('Đã đưa demo về ban đầu');
}

await main();
