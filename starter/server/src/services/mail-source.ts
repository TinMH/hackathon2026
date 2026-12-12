// Đọc nguyên thư của một nguồn `mock-mail:/messages/<id>` (màn hình xem nguồn và giám khảo ngữ nghĩa dùng chung).
import { PORTS, type MailMessage } from '@bark/shared';
import { HttpError } from '../lib/http.js';

const ORIGIN = `http://127.0.0.1:${PORTS.mockMail}`;

export function isMailRef(contentRef: string): boolean {
  return contentRef.startsWith('mock-mail:');
}

/** 400 nếu contentRef trỏ đi nơi khác (A1); lỗi mạng/HTTP thì ném Error để bên gọi tự quyết. */
export async function fetchMail(contentRef: string): Promise<MailMessage> {
  // Dựng URL rồi kiểm lại đích: contentRef kiểu "mock-mail:@host/..." không được đưa Control đi nơi khác.
  const target = new URL(contentRef.slice('mock-mail:'.length), ORIGIN);
  if (target.origin !== ORIGIN || !/^\/messages\/[^/]+$/.test(target.pathname)) {
    throw new HttpError(400, `Địa chỉ nguồn không hợp lệ: ${contentRef}`);
  }
  const res = await fetch(target, { signal: AbortSignal.timeout(2000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as MailMessage;
}
