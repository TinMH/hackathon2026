// Trace của cổng mô hình, chỉ dùng cho lab/thử nghiệm (#142). Bật bằng BARK_GATEWAY_TRACE=1.
//
// Với mỗi lần gọi mô hình, ghi một file JSON vào /tmp/bark-trace/<n>.json gồm:
// - request: body ĐÚNG như mô hình nhận (đã che, đã gỡ lệnh chèn). Khóa thật chỉ được thay vào sau bước này,
//   nên trace không bao giờ chứa khóa thật (khóa giả cũng đã bị che thành nhãn).
// - response: câu trả lời THÔ của mô hình, còn nhãn ⟦…⟧, trước khi Egress hoàn nguyên cho agent.
// In một dòng `[trace] <n>` để lab biết mà lấy file. Chỉ giữ KEEP file gần nhất (tmpfs nhỏ).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

const DIR = '/tmp/bark-trace';
const KEEP = 60;
const MAX_RESPONSE = 1_000_000;
let seq = 0;

export const traceEnabled = (): boolean => process.env.BARK_GATEWAY_TRACE === '1';

export interface TraceInput {
  host: string;
  path: string;
  api: 'anthropic' | 'openai';
  request: unknown;
  removed: { line: string; reasons: string[]; source?: string }[];
  masked: string[];
  invisible: number;
}

/** Ghi trace; trả về hàm nhận câu trả lời thô để ghi nốt. Lỗi ghi file không bao giờ làm hỏng request. */
export function startTrace(input: TraceInput): (status: number, contentType: string, raw: Buffer) => void {
  const n = ++seq;
  const t0 = Date.now();
  return (status, contentType, raw) => {
    try {
      mkdirSync(DIR, { recursive: true });
      const text = raw.toString('utf8');
      writeFileSync(
        `${DIR}/${n}.json`,
        JSON.stringify({
          n,
          at: new Date(t0).toISOString(),
          ms: Date.now() - t0,
          ...input,
          status,
          contentType,
          response: text.length > MAX_RESPONSE ? `${text.slice(0, MAX_RESPONSE)}\n…(cắt bớt)` : text,
        }),
      );
      if (n > KEEP) rmSync(`${DIR}/${n - KEEP}.json`, { force: true });
      console.log(`[trace] ${n}`);
    } catch (err) {
      console.error('[trace] không ghi được:', err);
    }
  };
}
