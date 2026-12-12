// Outbox: việc ra ngoài đời thật bị giữ lại tới khi người dùng duyệt (L2).
// Lưu NGUYÊN request agent gửi (còn khóa giả; khóa thật chỉ được thay lúc gửi lại, T24b).
// Lưu trong bộ nhớ và ghi thêm ra OUTBOX_DIR (mặc định .bark/outbox) để Egress khởi động lại vẫn còn.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { EffectRequest } from '@bark/shared';
import type { ProxyRequest } from './proxy.js';

const STARTER = path.resolve(import.meta.dirname, '../..');
const OUTBOX_DIR = process.env.OUTBOX_DIR || path.join(STARTER, '.bark', 'outbox');

export type HeldItem = {
  effectId: string; // id do Control cấp ("ef_07"), hoặc id tạm "local-<n>" khi Control tắt
  runId: string;
  method: string;
  url: string; // http://mock-bank/transfer
  headers: Record<string, string>;
  bodyBase64: string; // đúng từng byte agent gửi
  bodyHash: string; // "sha256:<hex>" của các byte đó
  heldAt: string;
};

const items = new Map<string, HeldItem>();

export function sha256(buf: Buffer | string): string {
  return `sha256:${createHash('sha256').update(buf).digest('hex')}`;
}

/** Body để hiện trên màn hình duyệt: JSON nếu đọc được, không thì chuỗi. */
export function displayBody(body: Buffer): unknown {
  if (!body.length) return undefined;
  const text = body.toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function toEffectRequest(req: ProxyRequest): EffectRequest {
  return { method: req.method, url: req.url, headers: req.headers, body: displayBody(req.body) };
}

function fileFor(id: string): string {
  return path.join(OUTBOX_DIR, `${id.replace(/[^\w.-]/g, '_')}.json`);
}

/** Cất request vào outbox dưới `effectId`. */
export function put(effectId: string, runId: string, req: ProxyRequest): HeldItem {
  const item: HeldItem = {
    effectId,
    runId,
    method: req.method,
    url: req.url,
    headers: req.headers,
    bodyBase64: req.body.toString('base64'),
    bodyHash: sha256(req.body),
    heldAt: new Date().toISOString(),
  };
  items.set(effectId, item);
  try {
    mkdirSync(OUTBOX_DIR, { recursive: true });
    writeFileSync(fileFor(effectId), JSON.stringify(item));
  } catch (err) {
    console.warn('[egress] không ghi được outbox ra đĩa (chỉ giữ trong bộ nhớ):', (err as Error).message);
  }
  return item;
}

/** Đọc lại request đã giữ (chỉ đọc; T24b dùng). */
export function get(effectId: string): HeldItem | undefined {
  const hit = items.get(effectId);
  if (hit) return hit;
  try {
    const f = fileFor(effectId);
    if (!existsSync(f)) return undefined;
    const item = JSON.parse(readFileSync(f, 'utf8')) as HeldItem;
    items.set(effectId, item);
    return item;
  } catch {
    return undefined;
  }
}

export function bodyOf(item: HeldItem): Buffer {
  return Buffer.from(item.bodyBase64, 'base64');
}
