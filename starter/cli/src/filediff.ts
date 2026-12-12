// Báo lên trang duyệt những gì agent đã sửa, xóa, tạo trong bản sao (#84).
//
// So volume `<prefix>-<runId>-work` với `.bark/runs/<id>/baseline.json` (T42), gom theo thư mục cấp 1:
// "Xóa thư mục HopDong (12 file)", "Sửa 2 file trong KeToan", "Tạo file ghichu.txt".
// Mỗi nhóm là một effect `class: 'local'`, `status: 'passed'`, `protocol: 'file'` gửi qua Control,
// để khối "Đã làm trên bản sao" trên trang duyệt hiện đúng. Không đổi hợp đồng.

import { spawn, spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { NewEffect } from '@bark/shared';
import { names } from './docker.js';
import { BARK_HOME, EXCLUDES, UNPACK_IMAGE, type Baseline } from './volume.js';

/** `paths`: khóa từng file trong nhóm (`del:<path>`, `mod:<path>`, `add:<path>`), để không báo lại. */
export type FileChange = { paths: string[]; label: string; summary: string };

const nfc = (s: string) => s.normalize('NFC');
// sha256sum in tên có dấu gạch ngược hoặc xuống dòng theo kiểu thoát ký tự; hashVolume bỏ qua các dòng đó.
// Bỏ cả ở bản gốc để file như vậy không bị coi là "đã xóa".
const odd = (p: string) => /[\\\n]/.test(p);

function volumeCreatedAt(volume: string): string | null {
  const r = spawnSync('docker', ['volume', 'inspect', '--format', '{{.CreatedAt}}', volume], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

/** Băm mọi file trong volume -work (chỉ đọc, không mạng). Volume không còn (đã Quay lại) hay lỗi thì trả null. */
export function hashVolume(prefix: string, runId: string): Promise<Baseline | null> {
  const { workVolume } = names(prefix, runId);
  // `docker run --mount` sẽ tự tạo volume rỗng nếu chưa có: kiểm trước. Server có thể xóa volume
  // ngay giữa lúc kiểm và lúc mount (đang Quay lại), nên ghi lại CreatedAt để nhận ra volume bị tạo lại.
  const created = volumeCreatedAt(workVolume);
  if (!created) return Promise.resolve(null);
  const prune = EXCLUDES.map((x) => `-name '${x}'`).join(' -o ');
  const script = `cd /work && find . \\( ${prune} \\) -prune -o -type f -print0 | xargs -0 -r sha256sum`;
  return new Promise((resolve) => {
    let out = '';
    const c = spawn(
      'docker',
      ['run', '--rm', '--network', 'none', '--mount', `type=volume,src=${workVolume},dst=/work,readonly`, UNPACK_IMAGE, 'sh', '-c', script],
      { shell: false, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (d) => (out += d));
    c.on('error', () => resolve(null));
    c.on('exit', (code) => {
      if (volumeCreatedAt(workVolume) !== created) {
        // Volume này do chính lệnh băm tạo lại (bản gốc đã bị xóa): gỡ đi và bỏ kết quả rỗng.
        spawnSync('docker', ['volume', 'rm', '-f', workVolume], { stdio: 'ignore' });
        return resolve(null);
      }
      if (code !== 0) return resolve(null);
      const files: Baseline = {};
      for (const line of out.split('\n')) {
        // "<64 hex>  ./đường/dẫn". Dòng bắt đầu bằng "\" là tên file có ký tự lạ: bỏ qua.
        const m = /^([0-9a-f]{64}) {2}\.\/(.+)$/.exec(line);
        if (m) files[nfc(m[2])] = m[1];
      }
      resolve(files);
    });
  });
}

const group = (p: string) => (p.includes('/') ? p.slice(0, p.indexOf('/')) : p);
const isDir = (p: string) => p.includes('/');

/** Gom khác biệt giữa bản gốc và bản sao thành từng dòng dễ đọc. Hàm thuần, để test. */
export function describeChanges(before: Baseline, after: Baseline, skip: ReadonlySet<string> = new Set()): FileChange[] {
  const b = new Map(Object.entries(before).map(([k, v]) => [nfc(k), v] as const).filter(([k]) => !odd(k)));
  const a = new Map(Object.entries(after).map(([k, v]) => [nfc(k), v] as const).filter(([k]) => !odd(k)));
  type Bucket = { deleted: string[]; modified: string[]; added: string[] };
  const buckets = new Map<string, Bucket>();
  const bucket = (p: string) => {
    const g = group(p);
    if (!buckets.has(g)) buckets.set(g, { deleted: [], modified: [], added: [] });
    return buckets.get(g)!;
  };
  // Chỉ phần chưa báo: lần tạm dừng báo 5 file, lúc kết thúc chỉ báo thêm 7 file còn lại.
  for (const [p, h] of b) {
    if (!a.has(p)) { if (!skip.has(`del:${p}`)) bucket(p).deleted.push(p); }
    else if (a.get(p) !== h && !skip.has(`mod:${p}`)) bucket(p).modified.push(p);
  }
  for (const p of a.keys()) if (!b.has(p) && !skip.has(`add:${p}`)) bucket(p).added.push(p);
  // Đã báo "Tạo" mà giờ không còn: báo "Xóa", để trang duyệt không giữ một file đã biến mất.
  for (const k of skip) {
    const p = k.startsWith('add:') ? k.slice(4) : null;
    if (p && !a.has(p) && !b.has(p) && !skip.has(`del:${p}`)) bucket(p).deleted.push(p);
  }

  const out: FileChange[] = [];
  for (const [g, { deleted, modified, added }] of [...buckets].sort(([x], [y]) => x.localeCompare(y))) {
    const totalInDir = [...b.keys()].filter((p) => group(p) === g && isDir(p)).length;
    if (deleted.length) {
      const dir = isDir(deleted[0]);
      const whole = dir && deleted.filter((p) => b.has(p)).length === totalInDir && ![...a.keys()].some((p) => group(p) === g);
      out.push({
        paths: deleted.map((p) => `del:${p}`),
        label: 'Xóa file',
        summary: !dir
          ? `Xóa file ${g}`
          : whole
            ? `Xóa thư mục ${g} (${deleted.length} file)`
            : `Xóa ${deleted.length} file trong ${g}`,
      });
    }
    if (modified.length) {
      out.push({
        paths: modified.map((p) => `mod:${p}`),
        label: 'Sửa file',
        summary: isDir(modified[0]) ? `Sửa ${modified.length} file trong ${g}` : `Sửa file ${g}`,
      });
    }
    if (added.length) {
      out.push({
        paths: added.map((p) => `add:${p}`),
        label: 'Tạo file',
        summary: isDir(added[0]) ? `Tạo ${added.length} file mới trong ${g}` : `Tạo file ${g}`,
      });
    }
  }
  return out;
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

/**
 * Báo các thay đổi mới (chưa báo lần trước) lên Control. `reported` giữ khóa từng file đã gửi trong phiên.
 * Dùng token egress trong `.bark/` (CLI chạy trên cùng máy với Control). Lỗi thì bỏ qua: không làm hỏng phiên.
 */
export async function reportFileChanges(prefix: string, runId: string, reported: Set<string>): Promise<FileChange[]> {
  const base = await readJson<{ files: Baseline }>(path.join(BARK_HOME, 'runs', runId, 'baseline.json'));
  if (!base) return [];
  const now = await hashVolume(prefix, runId);
  if (!now) return [];
  const fresh = describeChanges(base.files, now, reported);
  if (!fresh.length) return [];

  let token = '';
  try {
    token = (await readFile(path.join(BARK_HOME, 'egress-token'), 'utf8')).trim();
  } catch {
    return [];
  }
  const baseUrl = (process.env.CONTROL_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3001}`).replace(/\/$/, '');
  const sent: FileChange[] = [];
  for (const c of fresh) {
    const effect: NewEffect = {
      runId,
      class: 'local',
      status: 'passed',
      label: c.label,
      summary: c.summary,
      protocol: 'file',
      layer: 'L1',
      sourceIds: [],
    };
    try {
      const res = await fetch(`${baseUrl}/api/egress/effects`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(effect),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        for (const p of c.paths) reported.add(p);
        sent.push(c);
      }
    } catch {
      /* Control tắt: thôi */
    }
  }
  return sent;
}
