// Bản sao trong volume Docker và quay lại (T42).
//
// Agent chỉ làm trên volume `<prefix>-<runId>-work`. Thư mục gốc trên máy không bao giờ
// được bind-mount vào container. Quay lại = xóa volume.
//
// Dùng tay:
//   npx tsx cli/src/volume.ts create <prefix> <runId> <thư mục>
//   npx tsx cli/src/volume.ts rollback <prefix> <runId>

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { names } from './docker.js';

/** Thư mục không chép vào bản sao. */
export const EXCLUDES = ['node_modules', '.venv', 'dist'];

/** Image nhỏ dùng để bung tar vào volume. */
export const UNPACK_IMAGE = 'alpine:3.20';

/** Thư mục `.bark/` ở gốc `starter/`. */
export const BARK_HOME = process.env.BARK_HOME ?? path.resolve(import.meta.dirname, '../../.bark');

export type Baseline = Record<string, string>;

export interface CreateResult {
  volume: string;
  files: number;
  ms: number;
  baselinePath: string;
}

function guardVolume(prefix: string, runId: string): string {
  names(prefix, runId); // kiểm tên trước khi ghép
  return `${prefix}-${runId}-guard`;
}

/** tar của Windows (bsdtar) hiểu đường dẫn `C:\...`; tar của Git Bash thì không. */
function tarBinary(): string {
  if (process.platform === 'win32') return path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  return 'tar';
}

function run(cmd: string, args: string[], opts: { quiet?: boolean } = {}): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('exit', (code) => {
      if (!opts.quiet && code !== 0) process.stderr.write(err);
      resolve({ code: code ?? 1, out, err });
    });
  });
}

/** Bảng băm sha256 của mọi file thường trong thư mục, bỏ thư mục loại trừ và symlink. Khóa dùng dấu `/`. */
export async function hashTree(root: string, excludes: string[] = EXCLUDES): Promise<Baseline> {
  const result: Baseline = {};
  async function walk(dir: string, rel: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!excludes.includes(e.name)) await walk(abs, r);
      } else if (e.isFile()) {
        result[r] = await hashFile(abs);
      }
    }
  }
  await walk(root, '');
  return result;
}

function hashFile(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('error', reject)
      .on('end', () => resolve(h.digest('hex')));
  });
}

export async function volumeExists(name: string): Promise<boolean> {
  return (await run('docker', ['volume', 'inspect', name], { quiet: true })).code === 0;
}

/** Tạo volume bản sao, chép `srcDir` vào bằng tar nối ống, ghi bảng băm gốc. */
export async function createWorkVolume(prefix: string, runId: string, srcDir: string): Promise<CreateResult> {
  const { workVolume } = names(prefix, runId);
  const src = path.resolve(srcDir);
  if (!(await stat(src)).isDirectory()) throw new Error(`Không phải thư mục: ${src}`);
  if (await volumeExists(workVolume)) throw new Error(`Volume ${workVolume} đã có. Dùng mã phiên khác hoặc quay lại phiên cũ trước.`);

  const started = Date.now();
  const baseline = await hashTree(src);

  const created = await run('docker', ['volume', 'create', '--label', 'bark=work', workVolume]);
  if (created.code !== 0) throw new Error(`Không tạo được volume ${workVolume}`);

  try {
    await pipeTarIntoVolume(src, workVolume);
  } catch (err) {
    await run('docker', ['volume', 'rm', '-f', workVolume], { quiet: true });
    throw err;
  }

  const dir = path.join(BARK_HOME, 'runs', runId);
  await mkdir(dir, { recursive: true });
  const baselinePath = path.join(dir, 'baseline.json');
  await writeFile(baselinePath, JSON.stringify({ source: src, createdAt: new Date().toISOString(), files: baseline }, null, 2));

  return { volume: workVolume, files: Object.keys(baseline).length, ms: Date.now() - started, baselinePath };
}

/** Chép `src` (hoặc chỉ các đường dẫn `only` trong đó) vào volume, chủ sở hữu uid 1000. */
export function pipeTarIntoVolume(src: string, volume: string, only?: string[]): Promise<void> {
  const tarArgs = ['-C', src, ...EXCLUDES.flatMap((x) => ['--exclude', x]), '-cf', '-', ...(only?.length ? only : ['.'])];
  const dockerArgs = [
    'run', '-i', '--rm', '--network', 'none',
    '--mount', `type=volume,src=${volume},dst=/work`,
    UNPACK_IMAGE, 'sh', '-c', 'tar -xf - -C /work && chown -R 1000:1000 /work',
  ];
  return new Promise((resolve, reject) => {
    const tar = spawn(tarBinary(), tarArgs, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    const dock = spawn('docker', dockerArgs, { shell: false, stdio: ['pipe', 'ignore', 'pipe'] });
    let errText = '';
    tar.stderr.on('data', (d) => (errText += d));
    dock.stderr.on('data', (d) => (errText += d));
    tar.stdout.pipe(dock.stdin);
    let tarCode: number | null = null;
    let dockCode: number | null = null;
    const done = () => {
      if (tarCode === null || dockCode === null) return;
      if (tarCode === 0 && dockCode === 0) resolve();
      else reject(new Error(`Chép vào volume lỗi (tar ${tarCode}, docker ${dockCode}): ${errText.trim()}`));
    };
    tar.on('error', reject);
    dock.on('error', reject);
    tar.on('exit', (c) => { tarCode = c ?? 1; done(); });
    dock.on('exit', (c) => { dockCode = c ?? 1; done(); });
  });
}

/** Quay lại: bỏ container agent và Egress (nếu còn) cùng mọi volume của phiên. Không đụng phiên khác. */
export async function rollback(prefix: string, runId: string): Promise<string[]> {
  const n = names(prefix, runId);
  const removed: string[] = [];
  for (const c of [n.container, n.egressContainer]) {
    // `docker rm -f` không báo lỗi khi container không có, nên kiểm trước để danh sách in ra đúng.
    if ((await run('docker', ['container', 'inspect', c], { quiet: true })).code !== 0) continue;
    const r = await run('docker', ['rm', '-f', c]);
    if (r.code !== 0) throw new Error(`Không xóa được container ${c}`);
    removed.push(c);
  }
  for (const vol of [n.workVolume, guardVolume(prefix, runId), n.sockVolume]) {
    if (await volumeExists(vol)) {
      const r = await run('docker', ['volume', 'rm', vol]);
      if (r.code !== 0) throw new Error(`Không xóa được volume ${vol}`);
      removed.push(vol);
    }
  }
  return removed;
}

async function cli(argv: string[]): Promise<number> {
  const [cmd, prefix, runId, dir] = argv;
  if (cmd === 'create' && prefix && runId && dir) {
    const r = await createWorkVolume(prefix, runId, dir);
    console.log(`Đã chép ${r.files} file vào ${r.volume} trong ${(r.ms / 1000).toFixed(1)} giây. Bảng băm gốc: ${r.baselinePath}`);
    return 0;
  }
  if (cmd === 'rollback' && prefix && runId) {
    const removed = await rollback(prefix, runId);
    console.log(removed.length ? `Đã quay lại: xóa ${removed.join(', ')}` : 'Không có volume nào của phiên này.');
    return 0;
  }
  console.error('Dùng: volume.ts create <prefix> <runId> <thư mục> | rollback <prefix> <runId>');
  return 2;
}

if (import.meta.main) {
  process.exitCode = await cli(process.argv.slice(2));
}
