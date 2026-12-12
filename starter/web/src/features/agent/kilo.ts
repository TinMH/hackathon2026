// Gọi /api/kilo: chat với Kilo Code thật (kilo acp) trên bản sao của project. Xem server/src/routes/kilo.ts.

export type KiloChange = { path: string; kind: 'added' | 'modified' | 'deleted' };
export type KiloEvent =
  | { type: 'text'; text: string; messageId?: string }
  | { type: 'tool'; id: string; kind: string; title: string; path?: string; failed?: boolean; masked?: boolean }
  | { type: 'ask'; askId: string; kind: string; title: string; command?: string; description?: string; reasons?: string[] }
  | { type: 'auto'; command?: string }
  | { type: 'end'; stopReason: string; changes: KiloChange[]; masks?: { fake: string; real: string }[] }
  | { type: 'error'; message: string };

export type KiloSession = { sid: string; copy: string; model?: string; models: { id: string; name: string }[] };

export class KiloError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`/api/kilo${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...(init.body ? { 'content-type': 'application/json' } : {}) },
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new KiloError(0, 'Không kết nối được Bark Control (npm run dev)');
  }
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new KiloError(res.status, res.status === 401 ? 'Mã Bàn khóa không đúng hoặc đã đổi' : (j?.error ?? `Lỗi ${res.status}`));
  }
  return res;
}

const json = <T>(r: Response) => r.json() as Promise<T>;

export const kiloApi = {
  open: (token: string, workspace: string, model?: string) =>
    call('/session', token, { method: 'POST', body: JSON.stringify({ workspace, model }) }).then(json<KiloSession>),
  permission: (token: string, sid: string, askId: string, allow: boolean) =>
    call(`/session/${sid}/permission`, token, { method: 'POST', body: JSON.stringify({ askId, allow }) }),
  cancel: (token: string, sid: string) => call(`/session/${sid}/cancel`, token, { method: 'POST' }).catch(() => undefined),
  apply: (token: string, sid: string, paths?: string[]) =>
    call(`/session/${sid}/apply`, token, { method: 'POST', body: JSON.stringify({ paths }) }).then(json<{ applied: KiloChange[]; backup: string | null }>),
  discard: (token: string, sid: string, paths?: string[]) =>
    call(`/session/${sid}/discard`, token, { method: 'POST', body: JSON.stringify({ paths }) }).then(json<{ discarded: KiloChange[] }>),
  changes: (token: string, sid: string) => call(`/session/${sid}/changes`, token).then(json<KiloChange[]>),

  async prompt(token: string, sid: string, text: string, onEvent: (e: KiloEvent) => void, signal: AbortSignal): Promise<void> {
    const res = await call(`/session/${sid}/prompt`, token, { method: 'POST', body: JSON.stringify({ text }), signal });
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const l of lines) if (l.trim()) onEvent(JSON.parse(l) as KiloEvent);
    }
  },
};
