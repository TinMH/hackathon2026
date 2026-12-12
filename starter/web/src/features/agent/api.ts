// Gọi /api/agent: chạy harness thật trên project thật bên trong Bark (xem server/src/routes/agent.ts).
import { useCallback, useEffect, useState } from 'react';
import { initReviewToken } from '@/features/review/api';

export type HarnessStatus = {
  id: string;
  name: string;
  key: string | null;
  hosts: string[];
  installed: boolean;
  keyReady: boolean;
  ready: boolean;
};

export type AgentEvent =
  | { type: 'log'; stream: 'out' | 'err'; line: string }
  | { type: 'meta'; runId?: string; reviewPath?: string }
  | { type: 'end'; code: number; runId?: string };

const TOKEN_KEY = 'bark_ui_token';

export function getToken(): string | null {
  return initReviewToken();
}

export function saveToken(raw: string): string | null {
  // Nhận cả nguyên link Bàn khóa (…#t=xxx) lẫn mã trần.
  const t = (/[#&?]t=([a-f0-9]+)/i.exec(raw)?.[1] ?? raw).trim();
  if (!/^[a-f0-9]{16,}$/i.test(t)) return null;
  sessionStorage.setItem(TOKEN_KEY, t);
  return t;
}

async function call(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`/api/agent${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.body ? { 'content-type': 'application/json' } : {}) },
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(res.status === 401 ? 'Mã Bàn khóa không đúng hoặc đã đổi' : (j?.error ?? `Lỗi ${res.status}`));
  }
  return res;
}

export function useHarnessList(token: string | null) {
  const [list, setList] = useState<HarnessStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    if (!token) return;
    setError(null);
    call('/harnesses', token)
      .then((r) => r.json() as Promise<HarnessStatus[]>)
      .then(setList)
      .catch((e: Error) => setError(e.message === 'Failed to fetch' ? 'Không kết nối được Bark Control (npm run dev)' : e.message));
  }, [token]);
  useEffect(reload, [reload]);
  return { list, error, reload };
}

/** Chạy một lượt; đọc luồng NDJSON và gọi onEvent cho từng sự kiện. */
export async function runAgent(
  token: string,
  body: { harness: string; workspace: string; prompt: string },
  onEvent: (e: AgentEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await call('/run', token, { method: 'POST', body: JSON.stringify(body), signal });
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const l of lines) if (l.trim()) onEvent(JSON.parse(l) as AgentEvent);
  }
}

export function stopAgent(token: string): Promise<unknown> {
  return call('/stop', token, { method: 'POST' }).catch(() => undefined);
}

/**
 * Gom log của `bark run` thành câu trả lời trong chat:
 * - lời agent (giữa "▶ Agent đang chạy" và "■ Phiên dừng"), bỏ các dòng tự kiểm của Bark;
 * - thay đổi file trên bản sao, tóm tắt cuối phiên, lỗi trước khi agent chạy.
 */
export class RunTranscript {
  agent: string[] = [];
  changes: string[] = [];
  errors: string[] = [];
  summary = '';
  runId?: string;
  reviewPath?: string;
  code?: number;
  private phase: 'setup' | 'agent' | 'done' = 'setup';

  push(e: AgentEvent): void {
    if (e.type === 'meta') {
      this.runId = e.runId ?? this.runId;
      this.reviewPath = e.reviewPath ?? this.reviewPath;
      return;
    }
    if (e.type === 'end') {
      this.code = e.code;
      this.runId = e.runId ?? this.runId;
      return;
    }
    const l = e.line;
    if (/^▶/.test(l)) return void (this.phase = 'agent');
    if (/^■/.test(l)) {
      this.phase = 'done';
      this.summary = l.replace(/^■\s*/, '');
      return;
    }
    const change = /^\s*Bản sao: ((?:Sửa|Xóa|Tạo|Đổi tên).*)$/.exec(l)?.[1];
    if (change) return void this.changes.push(change);
    if (/^\s*🔴/.test(l)) return void this.changes.push(l.trim().replace(/^🔴\s*/, '⚠ '));
    if (/^Bark tự kiểm|^\s*\[[✔✘!x ]\]|^\s*Kết quả: \d|^\s*Tự kiểm:|^\s*Control trả|^\s*Mở trang duyệt|^\s*Quay lại như|^\s*Trang duyệt/.test(l)) return;
    if (this.phase === 'agent') this.agent.push(l);
    else if (e.stream === 'err' && /Bark:|lỗi|không/i.test(l)) this.errors.push(l.trim());
  }

  /** Lời agent (và lỗi trước khi chạy) để hiện như câu trả lời. */
  text(running: boolean): string {
    const out: string[] = [];
    if (this.errors.length) out.push(this.errors.join('\n'));
    const said = this.agent.join('\n').trim();
    if (said) out.push(said);
    else if (running) out.push(this.phase === 'agent' ? '_Agent đang làm việc trong lồng Bark…_' : '_Bark đang chép project ra bản sao và dựng lồng cách ly…_');
    else if (!this.errors.length) out.push('_Agent không nói gì._');
    return out.join('\n\n');
  }
}
