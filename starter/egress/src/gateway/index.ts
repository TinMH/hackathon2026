// Cổng mô hình (#142): Egress đứng giữa agent và API mô hình (mặc định api.anthropic.com).
// - TẮT mặc định; bật bằng `BARK_MODEL_GATEWAY=1`. Host mô hình: `BARK_MODEL_HOSTS` (danh sách cách nhau dấu phẩy).
// - Request Messages API: che dữ liệu nhạy cảm (redact.ts), gỡ dòng nghi chèn lệnh trong kết quả tool (injection.ts),
//   bọc kết quả tool là "dữ liệu không tin cậy", và nhắc mô hình trong `system` khi đã gỡ gì đó.
// - Câu trả lời của mô hình: đổi nhãn về giá trị thật trước khi tới agent.
// File này không import hosts.ts / policy.ts để tránh vòng import.
import { filterInjection, stripInvisible, warningFor, wrapUntrusted, type Flag } from './injection.js';
import { Vault, type Finding } from './redact.js';

/** Bảng nhãn của phiên (một Egress = một phiên). */
export const vault = new Vault();

export function modelGatewayEnabled(): boolean {
  return process.env.BARK_MODEL_GATEWAY === '1';
}

function modelHosts(): string[] {
  const raw = process.env.BARK_MODEL_HOSTS || 'api.anthropic.com';
  return raw
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

/** Host đã chuẩn hóa có phải host mô hình không. Khớp chính xác, không wildcard. */
export function isModelHost(host: string): boolean {
  return modelHosts().includes(host);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export type Transformed = { body: unknown; masked: Finding[]; removed: Flag[]; invisible: number };

/**
 * Biến đổi body JSON của Anthropic Messages API (không sửa bản gốc):
 * - `messages[].content`: chuỗi hoặc khối `text` → che; khối `tool_result` → bỏ ký tự ẩn, gỡ dòng chèn lệnh, che, bọc.
 * - `system`: chỉ che.
 * - Có dòng bị gỡ → thêm lời nhắc vào cuối `system` (giữ nguyên dạng chuỗi hay mảng khối).
 */
export function transformMessagesRequest(body: unknown): Transformed {
  const masked: Finding[] = [];
  const removed: Flag[] = [];
  let invisible = 0;
  const mask = (s: string) => {
    const r = vault.mask(s);
    masked.push(...r.findings);
    return r.text;
  };
  const untrusted = (s: string, source: string) => {
    const inv = stripInvisible(s);
    const f = filterInjection(inv.text);
    invisible += inv.count + f.invisible;
    removed.push(...f.removed);
    return wrapUntrusted(mask(f.text), source);
  };
  if (!isObj(body)) return { body, masked, removed, invisible };
  const out: Obj = { ...body };

  const textBlock = (b: unknown): unknown =>
    isObj(b) && b.type === 'text' && typeof b.text === 'string' ? { ...b, text: mask(b.text) } : b;

  if (Array.isArray(body.messages)) {
    out.messages = body.messages.map((m) => {
      if (!isObj(m)) return m;
      if (typeof m.content === 'string') return { ...m, content: mask(m.content) };
      if (!Array.isArray(m.content)) return m;
      const content = m.content.map((b) => {
        if (!isObj(b)) return b;
        if (b.type === 'text') return textBlock(b);
        // tool_use cũ được agent gửi lại mỗi lượt; câu trả lời đã được hoàn nguyên nên input chứa giá trị thật → che lại.
        if (b.type === 'tool_use' && b.input !== undefined) {
          // Nhãn không có ký tự đặc biệt của JSON nên che trên chuỗi JSON rồi parse lại vẫn hợp lệ.
          return { ...b, input: JSON.parse(mask(JSON.stringify(b.input))) };
        }
        if (b.type !== 'tool_result') return b;
        const source = typeof b.tool_use_id === 'string' ? b.tool_use_id : 'tool';
        if (typeof b.content === 'string') return { ...b, content: untrusted(b.content, source) };
        if (Array.isArray(b.content)) {
          return {
            ...b,
            content: b.content.map((x) =>
              isObj(x) && x.type === 'text' && typeof x.text === 'string' ? { ...x, text: untrusted(x.text, source) } : x,
            ),
          };
        }
        return b;
      });
      return { ...m, content };
    });
  }

  if (typeof body.system === 'string') out.system = mask(body.system);
  else if (Array.isArray(body.system)) out.system = body.system.map(textBlock);

  if (removed.length) {
    const warning = warningFor([...new Set(removed.flatMap((f) => f.reasons))]);
    if (Array.isArray(out.system)) out.system = [...out.system, { type: 'text', text: warning }];
    else if (typeof out.system === 'string' && out.system) out.system = `${out.system}\n\n${warning}`;
    else out.system = warning;
  }
  return { body: out, masked, removed, invisible };
}

/**
 * Đổi nhãn về giá trị thật trong câu trả lời của mô hình (JSON hoặc SSE).
 * Giới hạn đã biết: với SSE, nhãn bị cắt đôi qua hai `content_block_delta` liên tiếp thì không được hoàn nguyên.
 */
export function restoreResponse(body: Buffer, contentType: string): Buffer {
  const ct = contentType.toLowerCase();
  if (ct.includes('event-stream')) {
    const text = body.toString('utf8');
    if (!text.includes('⟦')) return body;
    return Buffer.from(restoreSse(text), 'utf8');
  }
  if (!ct.includes('json')) return body;
  const text = body.toString('utf8');
  const restored = vault.unmaskJson(text);
  return restored === text ? body : Buffer.from(restored, 'utf8');
}

/** Phần cuối chuỗi có thể là nhãn chưa đóng (`⟦SĐ`), cần ghép với sự kiện sau. */
const OPEN_LABEL = /⟦[^⟦⟧\s]{0,24}$/;

/**
 * SSE: mô hình stream từng mẩu chữ, nên một nhãn có thể bị cắt qua nhiều sự kiện (`⟦S` + `ĐT_1⟧`).
 * Mỗi chuỗi trong JSON của sự kiện được nối với phần dở của sự kiện trước có CÙNG vị trí
 * (khóa = `index` của sự kiện + đường dẫn JSON, ví dụ `choices.0.delta.content`), rồi mới hoàn nguyên.
 * Phần dở được giữ lại, đẩy sang sự kiện sau; hết stream mà còn dở thì trả nguyên văn vào sự kiện cuối có khóa đó.
 */
export function restoreSse(text: string): string {
  const lines = text.split('\n');
  const carry = new Map<string, string>();
  const lastAt = new Map<string, { line: number; obj: unknown; set: (v: string) => void; get: () => string }>();
  const parsed: (unknown | null)[] = lines.map(() => null);
  lines.forEach((line, i) => {
    if (!line.startsWith('data:')) return;
    const raw = line.slice(5).trim();
    if (!raw.startsWith('{')) return;
    let ev: unknown;
    try {
      ev = JSON.parse(raw);
    } catch {
      lines[i] = vault.unmaskJson(line);
      return;
    }
    const prefix = isObj(ev) && typeof ev.index === 'number' ? `#${ev.index}` : '';
    const walk = (node: unknown, path: string) => {
      if (Array.isArray(node)) node.forEach((v, k) => visit(node, k, v, `${path}.${k}`));
      else if (isObj(node)) for (const [k, v] of Object.entries(node)) visit(node, k, v, `${path}.${k}`);
    };
    const visit = (parent: any, k: string | number, v: unknown, path: string) => {
      if (typeof v !== 'string') return walk(v, path);
      const key = prefix + path;
      let s = (carry.get(key) ?? '') + v;
      const m = OPEN_LABEL.exec(s);
      carry.set(key, m ? m[0] : '');
      if (m) s = s.slice(0, m.index);
      parent[k] = vault.unmask(s);
      lastAt.set(key, { line: i, obj: ev, set: (x) => (parent[k] = x), get: () => parent[k] });
    };
    walk(ev, '');
    parsed[i] = ev;
  });
  for (const [key, rest] of carry) {
    const at = lastAt.get(key);
    if (rest && at) at.set(at.get() + vault.unmask(rest));
  }
  return lines.map((l, i) => (parsed[i] === null ? l : `data: ${JSON.stringify(parsed[i])}`)).join('\n');
}

// ---------- Định dạng OpenAI Chat Completions (ZenMux, OpenRouter... qua `@ai-sdk/openai-compatible`) ----------

/** Đường dẫn được gateway biến đổi: Anthropic `/v1/messages*` hoặc OpenAI `…/chat/completions`. */
export function modelApiOf(path: string): 'anthropic' | 'openai' | null {
  const p = path.split('?')[0];
  if (p.startsWith('/v1/messages')) return 'anthropic';
  if (p.endsWith('/chat/completions')) return 'openai';
  return null;
}

/**
 * Biến đổi body Chat Completions (không sửa bản gốc):
 * - `system`/`developer`/`user`/`assistant`: nội dung chuỗi hoặc mảng `{type:'text'}` → che.
 * - `assistant.tool_calls[].function.arguments` (chuỗi JSON agent gửi lại) → che.
 * - `tool` (kết quả tool): bỏ ký tự ẩn, gỡ dòng chèn lệnh, che, bọc thẻ của phiên.
 * - Có dòng bị gỡ → thêm một message `system` cảnh báo ở đầu danh sách.
 */
export function transformChatRequest(body: unknown): Transformed {
  const masked: Finding[] = [];
  const removed: Flag[] = [];
  let invisible = 0;
  const mask = (s: string) => {
    const r = vault.mask(s);
    masked.push(...r.findings);
    return r.text;
  };
  const untrusted = (s: string, source: string) => {
    const inv = stripInvisible(s);
    const f = filterInjection(inv.text);
    invisible += inv.count + f.invisible;
    removed.push(...f.removed);
    return wrapUntrusted(mask(f.text), source);
  };
  if (!isObj(body) || !Array.isArray(body.messages)) return { body, masked, removed, invisible };
  const content = (c: unknown, fn: (s: string) => string): unknown => {
    if (typeof c === 'string') return fn(c);
    if (Array.isArray(c)) return c.map((x) => (isObj(x) && x.type === 'text' && typeof x.text === 'string' ? { ...x, text: fn(x.text) } : x));
    return c;
  };
  const messages: unknown[] = body.messages.map((m) => {
    if (!isObj(m)) return m;
    if (m.role === 'tool') {
      const source = typeof m.tool_call_id === 'string' ? m.tool_call_id : 'tool';
      return { ...m, content: content(m.content, (s) => untrusted(s, source)) };
    }
    const out: Obj = { ...m, content: content(m.content, mask) };
    if (Array.isArray(m.tool_calls)) {
      out.tool_calls = m.tool_calls.map((t) =>
        isObj(t) && isObj(t.function) && typeof t.function.arguments === 'string'
          ? { ...t, function: { ...t.function, arguments: mask(t.function.arguments) } }
          : t,
      );
    }
    return out;
  });
  if (removed.length) {
    messages.unshift({ role: 'system', content: warningFor([...new Set(removed.flatMap((f) => f.reasons))]) });
  }
  return { body: { ...body, messages }, masked, removed, invisible };
}
