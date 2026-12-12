// Bảng tên host agent thấy → nơi Egress thật sự gửi tới (hợp đồng mục 3.1).
// Chỉ host có trong bảng mới đi ra được; mọi host khác bị chặn TRƯỚC khi phân giải DNS (N4).
import { HOST_GATEWAY, HOST_MAP } from '@bark/shared';

/** Trong container Egress: host.docker.internal. Chạy thử trên máy: MOCK_HOST=127.0.0.1. */
const MOCK_HOST = process.env.MOCK_HOST || HOST_GATEWAY;

export type Upstream = { hostname: string; port: number };

/** `Mock-Bank.:80` → `mock-bank`. Bỏ cổng, dấu chấm cuối, ngoặc IPv6; viết thường. */
export function normalizeHost(raw: string): string {
  let h = raw.trim().toLowerCase();
  if (h.startsWith('[')) h = h.slice(1, h.indexOf(']') > 0 ? h.indexOf(']') : undefined);
  else if (h.includes(':')) h = h.slice(0, h.lastIndexOf(':'));
  return h.replace(/\.+$/, '');
}

/** Đích thật cho một host đã chuẩn hóa, hoặc `null` nếu host không được phép. Khớp chính xác, không wildcard (Y11). */
export function upstreamFor(host: string): Upstream | null {
  const port = Object.hasOwn(HOST_MAP, host) ? HOST_MAP[host] : undefined;
  return port ? { hostname: MOCK_HOST, port } : null;
}
