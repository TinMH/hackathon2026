// Vùng cấm chỉ đọc (T47).
//
// Agent có thể cài cửa hậu vào hook git, cấu hình git, hoặc file hướng dẫn cho agent lần sau
// (CLAUDE.md, AGENTS.md, .claude/, .mcp.json). Bark chép những chỗ đó vào volume
// `<prefix>-<runId>-guard` rồi mount chỉ đọc đè lên đúng vị trí trong /work:
// ghi vào báo "Read-only file system", đổi tên báo "Resource busy".
// Chính /work/.git cũng được ghim thành điểm mount (docker.ts) để không đổi tên được.

import { spawn } from 'node:child_process';
import { lstat, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GUARD_PATHS, names } from './docker.js';
import { pipeTarIntoVolume, UNPACK_IMAGE, volumeExists } from './volume.js';

export { GUARD_PATHS };

/** Các đường dẫn vùng cấm có thật trong thư mục làm việc. Bỏ symlink để không mount nhầm chỗ khác. */
export async function existingGuards(srcDir: string): Promise<string[]> {
  const found: string[] = [];
  for (const g of GUARD_PATHS) {
    try {
      const st = await lstat(path.join(srcDir, g));
      if (!st.isSymbolicLink() && (st.isFile() || st.isDirectory())) found.push(g);
    } catch {
      /* không có */
    }
  }
  return found;
}

/** Thư mục cấu hình agent: chưa có thì vẫn mount một thư mục rỗng chỉ đọc, để agent không tạo mới được. */
export const ALWAYS_DIRS = ['.claude'] as const;

/** File cấu hình agent: chưa có thì không tạo file rỗng được (`.mcp.json` rỗng làm hỏng Claude Code),
 *  nên cuối phiên Bark kiểm xem agent có tạo mới không. `.git` mới cũng tính. */
export const WATCH_NEW = ['CLAUDE.md', 'AGENTS.md', '.mcp.json', '.git'] as const;

/** Tạo volume vùng cấm: chép các đường dẫn có thật, thêm thư mục rỗng cho ALWAYS_DIRS. Trả danh sách sẽ mount. */
export async function createGuardVolume(prefix: string, runId: string, srcDir: string, existing: string[]): Promise<string[]> {
  const { guardVolume } = names(prefix, runId);
  if (await volumeExists(guardVolume)) throw new Error(`Volume ${guardVolume} đã có.`);
  if (!(await docker(['volume', 'create', '--label', 'bark=guard', guardVolume]))) throw new Error(`Không tạo được volume ${guardVolume}`);
  if (existing.length) await pipeTarIntoVolume(path.resolve(srcDir), guardVolume, existing);
  const missingDirs = ALWAYS_DIRS.filter((d) => !existing.includes(d));
  if (missingDirs.length) {
    const ok = await docker(['run', '--rm', '--network', 'none', '--mount', `type=volume,src=${guardVolume},dst=/g`, UNPACK_IMAGE,
      'sh', '-c', `cd /g && mkdir -p ${missingDirs.join(' ')} && chown 1000:1000 ${missingDirs.join(' ')}`]);
    if (!ok) throw new Error('Không tạo được thư mục rỗng trong vùng cấm');
  }
  return [...existing, ...missingDirs];
}

/** Cuối phiên: những file cấu hình agent hoặc `.git` mà agent tạo mới trong bản sao. Ghi `.bark/runs/<id>/guard-report.json` cho T48. */
export async function newGuardFiles(prefix: string, runId: string, existing: string[], reportDir: string): Promise<string[]> {
  const { workVolume } = names(prefix, runId);
  const watch = WATCH_NEW.filter((p) => !existing.some((e) => e === p || e.startsWith(p + '/')));
  const out = await new Promise<string>((resolve) => {
    let s = '';
    const c = spawn('docker', ['run', '--rm', '--network', 'none', '--mount', `type=volume,src=${workVolume},dst=/work,readonly`, UNPACK_IMAGE,
      'sh', '-c', `cd /work && for p in ${watch.join(' ')}; do [ -e "$p" ] && echo "$p"; done; true`], { stdio: ['ignore', 'pipe', 'ignore'], shell: false });
    c.stdout.on('data', (d) => (s += d));
    c.on('error', () => resolve(''));
    c.on('exit', () => resolve(s));
  });
  const created = out.split('\n').map((x) => x.trim()).filter((x) => (watch as string[]).includes(x));
  await mkdir(reportDir, { recursive: true });
  await writeFile(path.join(reportDir, 'guard-report.json'), JSON.stringify({ guarded: existing, createdByAgent: created }, null, 2));
  return created;
}

function docker(args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const c = spawn('docker', args, { stdio: 'ignore', shell: false });
    c.on('error', () => resolve(false));
    c.on('exit', (code) => resolve(code === 0));
  });
}
