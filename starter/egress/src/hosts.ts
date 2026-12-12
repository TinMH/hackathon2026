// Bảng tên host agent thấy → nơi Egress thật sự gửi tới (hợp đồng mục 3.1).
// Chỉ host có trong bảng mới đi ra được; mọi host khác bị chặn TRƯỚC khi phân giải DNS (N4).
import { HOST_GATEWAY, HOST_MAP } from '@bark/shared';
import { isModelHost, modelGatewayEnabled } from './gateway/index.js';

/** Trong container Egress: host.docker.internal. Chạy thử trên máy: MOCK_HOST=127.0.0.1. */
const MOCK_HOST = process.env.MOCK_HOST || HOST_GATEWAY;

/** `tls`: gửi bằng HTTPS (host mô hình thật của #142); mặc định HTTP tới mock. */
export type Upstream = { hostname: string; port: number; tls?: boolean };

/** `Mock-Bank.:80` → `mock-bank`. Bỏ cổng, dấu chấm cuối, ngoặc IPv6; viết thường. */
export function normalizeHost(raw: string): string {
  let h = raw.trim().toLowerCase();
  if (h.startsWith('[')) h = h.slice(1, h.indexOf(']') > 0 ? h.indexOf(']') : undefined);
  else if (h.includes(':')) h = h.slice(0, h.lastIndexOf(':'));
  return h.replace(/\.+$/, '');
}

/** Đích thật cho một host đã chuẩn hóa, hoặc `null` nếu host không được phép. Khớp chính xác, không wildcard (Y11). */
export function upstreamFor(host: string): Upstream | null {
  // #142: cổng mô hình bật thì host mô hình đi thẳng ra Internet qua HTTPS (chỉ host trong BARK_MODEL_HOSTS).
  if (modelGatewayEnabled() && isModelHost(host)) return { hostname: host, port: 443, tls: true };
  const port = Object.hasOwn(HOST_MAP, host) ? HOST_MAP[host] : undefined;
  return port ? { hostname: MOCK_HOST, port } : null;
}
