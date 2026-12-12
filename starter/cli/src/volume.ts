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
import { createReadStream, realpathSync } from 'node:fs';
import { lstat, mkdir, readdir, readlink, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { names } from './docker.js';

/** Tên không chép vào bản sao, ở mọi cấp. `.bark` giữ khóa thật và token: agent không bao giờ được thấy (#119). */
export const EXCLUDES = ['node_modules', '.venv', 'dist', '.bark'];

/** Image nhỏ dùng để bung tar vào volume. */
export const UNPACK_IMAGE = 'alpine:3.20';

/** Thư mục `.bark/` ở gốc `starter/`. */
export const BARK_HOME = process.env.BARK_HOME ?? path.resolve(import.meta.dirname, '../../.bark');

export type Baseline = Record<string, string>;

/** Đường dẫn thật: đi theo symlink/junction để không lách được bằng liên kết. Chưa có thì giữ path.resolve. */
function real(p: string): string {
  try {
    return realpathSync.native(p);
  } catch {
    return path.resolve(p);
  }
}

/** `child` là `parent` hoặc nằm bên trong `parent`. */
function within(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Câu báo lỗi nếu thư mục làm việc không an toàn với `.bark`; hợp lệ thì null:
 * - là `.bark`, nằm trong `.bark`, hoặc nằm trong BARK_HOME (so theo đường dẫn thật);
 * - chứa BARK_HOME mà BARK_HOME không tên `.bark` (EXCLUDES không bỏ được, khóa thật sẽ bị chép).
 */
export function barkWorkspaceError(dir: string): string | null {
  const abs = real(dir);
  const home = real(BARK_HOME);
  const fold = (s: string) => (process.platform === 'win32' ? s.toLowerCase() : s);
  if (within(home, abs) || abs.split(/[\\/]/).some((seg) => fold(seg) === '.bark')) {
    return `Thư mục làm việc ${abs} là .bark hoặc nằm trong .bark (nơi giữ khóa thật và token). Hãy chọn thư mục khác.`;
  }
  if (within(abs, home) && fold(path.basename(home)) !== '.bark') {
    return `Thư mục làm việc ${abs} chứa BARK_HOME (${home}), nơi giữ khóa thật và token. Hãy chọn thư mục khác hoặc đặt BARK_HOME tên .bark.`;
  }
  return null;
}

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

// --- Luồng tar tự tạo ---
// Không dùng tar.exe của Windows: bsdtar sập (0xC0000005) khi tên file có ký tự ngoài bảng mã ANSI,
// ví dụ "Sạch" (#76). Ở đây Node đọc tên Unicode, ghi tên dạng byte UTF-8 vào header ustar;
// tar của alpine chỉ chép byte nên tên giữ nguyên. Tên dài hơn 100 byte dùng GNU LongLink.

const BLOCK = 512;

function octal(n: number, width: number): string {
  return n.toString(8).padStart(width - 1, '0') + '\0';
}

function tarHeader(name: Buffer, type: '0' | '2' | '5' | 'L', size: number, mode: number, mtime: number, link = ''): Buffer {
  const h = Buffer.alloc(BLOCK);
  name.copy(h, 0, 0, Math.min(name.length, 100));
  h.write(octal(mode, 8), 100, 'ascii');
  h.write(octal(0, 8), 108, 'ascii'); // uid: alpine chown lại 1000 sau khi bung
  h.write(octal(0, 8), 116, 'ascii');
  h.write(octal(size, 12), 124, 'ascii');
  h.write(octal(mtime, 12), 136, 'ascii');
  h.write('        ', 148, 'ascii'); // chỗ checksum tính như 8 dấu cách
  h.write(type, 156, 'ascii');
  Buffer.from(link, 'utf8').copy(h, 157, 0, 100);
  h.write('ustar\0', 257, 'ascii');
  h.write('00', 263, 'ascii');
  let sum = 0;
  for (const b of h) sum += b;
  h.write(octal(sum, 7) + ' ', 148, 'ascii');
  return h;
}

const padding = (size: number) => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK);

function entryHeader(rel: string, type: '0' | '2' | '5', size: number, mode: number, mtime: number, link = ''): Buffer[] {
  const name = Buffer.from(type === '5' ? `${rel}/` : rel, 'utf8');
  const out: Buffer[] = [];
  if (name.length > 100) {
    const long = Buffer.concat([name, Buffer.from([0])]);
    out.push(tarHeader(Buffer.from('././@LongLink'), 'L', long.length, 0o644, 0), long, padding(long.length));
  }
  out.push(tarHeader(name, type, size, mode, mtime, link));
  return out;
}

/** Luồng tar của `src` (hoặc chỉ các đường dẫn `only`), bỏ mọi mục có tên trong `excludes` ở bất kỳ cấp nào. */
async function* tarStream(src: string, only: string[] | undefined, excludes: string[]): AsyncGenerator<Buffer> {
  async function* entry(rel: string): AsyncGenerator<Buffer> {
    if (rel.split('/').some((seg) => excludes.includes(seg))) return;
    const abs = path.join(src, ...rel.split('/'));
    const st = await lstat(abs);
    const mtime = Math.floor(st.mtimeMs / 1000);
    if (st.isSymbolicLink()) {
      yield* entryHeader(rel, '2', 0, 0o777, mtime, await readlink(abs));
    } else if (st.isDirectory()) {
      yield* entryHeader(rel, '5', 0, 0o755, mtime);
      const names = (await readdir(abs)).sort();
      for (const n of names) yield* entry(`${rel}/${n}`);
    } else if (st.isFile()) {
      yield* entryHeader(rel, '0', st.size, 0o644, mtime);
      // File đổi kích thước trong lúc chép: cắt hoặc độn cho đúng số byte đã ghi ở header.
      let sent = 0;
      if (st.size > 0) {
        for await (const chunk of createReadStream(abs, { end: st.size - 1 })) {
          const part = (chunk as Buffer).subarray(0, st.size - sent);
          sent += part.length;
          if (part.length) yield part;
        }
      }
      if (sent < st.size) yield Buffer.alloc(st.size - sent);
      yield padding(st.size);
    }
  }
  const roots = only?.length ? only.map((p) => p.replace(/\\/g, '/').replace(/^\.\/|\/$/g, '')) : (await readdir(src)).sort();
  for (const r of roots) yield* entry(r);
  yield Buffer.alloc(BLOCK * 2);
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
      if (excludes.includes(e.name)) continue;
      if (e.isDirectory()) {
        await walk(abs, r);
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
  const barkErr = barkWorkspaceError(src);
  if (barkErr) throw new Error(barkErr);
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
export async function pipeTarIntoVolume(src: string, volume: string, only?: string[]): Promise<void> {
  const dockerArgs = [
    'run', '-i', '--rm', '--network', 'none',
    '--mount', `type=volume,src=${volume},dst=/work`,
    UNPACK_IMAGE, 'sh', '-c', 'tar -xf - -C /work && chown -R 1000:1000 /work',
  ];
  const dock = spawn('docker', dockerArgs, { shell: false, stdio: ['pipe', 'ignore', 'pipe'] });
  let errText = '';
  dock.stderr.on('data', (d) => (errText += d));
  const exited = new Promise<number>((resolve, reject) => {
    dock.on('error', reject);
    dock.on('exit', (c) => resolve(c ?? 1));
  });
  let packErr: unknown;
  try {
    await pipeline(Readable.from(tarStream(src, only, EXCLUDES)), dock.stdin);
  } catch (err) {
    packErr = err;
    dock.kill();
  }
  const code = await exited;
  if (packErr || code !== 0) {
    const why = packErr instanceof Error ? packErr.message : errText.trim();
    throw new Error(`Chép vào volume lỗi (docker ${code}): ${why}`);
  }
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
