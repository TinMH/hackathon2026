// Vùng cấm chỉ đọc (T47).
//
// Agent có thể cài cửa hậu vào hook git, cấu hình git, hoặc file hướng dẫn cho agent lần sau
// (CLAUDE.md, AGENTS.md, .claude/, .mcp.json). Bark chép những chỗ đó vào volume
// `<prefix>-<runId>-guard` rồi mount chỉ đọc đè lên đúng vị trí trong /work:
// ghi vào báo "Read-only file system", đổi tên báo "Resource busy".

import { spawn } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { GUARD_PATHS, names } from './docker.js';
import { pipeTarIntoVolume, volumeExists } from './volume.js';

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

/** Tạo volume vùng cấm chứa bản sao các đường dẫn đó. Trả danh sách đã chép. */
export async function createGuardVolume(prefix: string, runId: string, srcDir: string, guards: string[]): Promise<string[]> {
  if (guards.length === 0) return [];
  const { guardVolume } = names(prefix, runId);
  if (await volumeExists(guardVolume)) throw new Error(`Volume ${guardVolume} đã có.`);
  const ok = await new Promise<boolean>((resolve) => {
    const c = spawn('docker', ['volume', 'create', '--label', 'bark=guard', guardVolume], { stdio: 'ignore', shell: false });
    c.on('error', () => resolve(false));
    c.on('exit', (code) => resolve(code === 0));
  });
  if (!ok) throw new Error(`Không tạo được volume ${guardVolume}`);
  await pipeTarIntoVolume(path.resolve(srcDir), guardVolume, guards);
  return guards;
}
