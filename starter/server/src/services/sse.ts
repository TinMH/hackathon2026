// Đẩy cập nhật tức thì lên màn hình duyệt (T32). Một kênh cho mỗi phiên; trình duyệt mở
// `GET /api/events?run=<id>&t=<ui-token>`. Sự kiện: `effect` (Effect), `run` (Run) và `ping`
// (`{at}`, mỗi PING_MS). `ping` là sự kiện có tên chứ không phải dòng chú thích `: ping`, vì
// EventSource không báo dòng chú thích cho JS: màn hình duyệt dựa vào `ping` để biết kết nối
// còn sống (qua proxy của Vite, Control tắt thì trình duyệt không nhận được lỗi nào).
import type { Response } from 'express';
import type { Effect, Run, SseEvent } from '@bark/shared';

/** Khoảng gửi `ping`. Giao diện coi kết nối đã chết nếu quá ~2 lần khoảng này không nhận gì. */
export const PING_MS = 15_000;
const clients = new Map<string, Set<Response>>();

/** Gắn một kết nối SSE vào phiên. Trả hàm gỡ. */
export function subscribe(runId: string, res: Response): () => void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  res.write('retry: 2000\n: ok\n\n');

  let set = clients.get(runId);
  if (!set) clients.set(runId, (set = new Set()));
  set.add(res);

  const ping = setInterval(() => write(res, `event: ping\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`), PING_MS);
  return () => {
    clearInterval(ping);
    const s = clients.get(runId);
    s?.delete(res);
    if (s && s.size === 0) clients.delete(runId);
  };
}

function write(res: Response, chunk: string): void {
  res.write(chunk);
  // compression() bọc res: phải flush thì trình duyệt mới nhận ngay.
  (res as Response & { flush?: () => void }).flush?.();
}

export function publish(ev: SseEvent): void {
  const runId = ev.type === 'effect' ? ev.data.runId : ev.data.id;
  const set = clients.get(runId);
  if (!set) return;
  const chunk = `event: ${ev.type}\ndata: ${JSON.stringify(ev.data)}\n\n`;
  for (const res of set) write(res, chunk);
}

export const publishEffect = (data: Effect) => publish({ type: 'effect', data });
export const publishRun = (data: Run) => publish({ type: 'run', data });

/** Số kết nối đang mở (để test). */
export function listenerCount(runId: string): number {
  return clients.get(runId)?.size ?? 0;
}
