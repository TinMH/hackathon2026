// Cổng mô hình (#142): Egress đứng giữa agent và API mô hình (mặc định api.anthropic.com).
// - TẮT mặc định; bật bằng `BARK_MODEL_GATEWAY=1`. Host mô hình: `BARK_MODEL_HOSTS` (danh sách cách nhau dấu phẩy).
// - Request Messages API: che dữ liệu nhạy cảm (redact.ts), gỡ dòng nghi chèn lệnh trong kết quả tool (injection.ts),
//   bọc kết quả tool là "dữ liệu không tin cậy", và nhắc mô hình trong `system` khi đã gỡ gì đó.
// - Câu trả lời của mô hình: đổi nhãn về giá trị thật trước khi tới agent.
// File này không import hosts.ts / policy.ts để tránh vòng import.
import { TOOL_DESC_IGNORE, filterInjection, stripInvisible, warningFor, wrapUntrusted, type Flag } from './injection.js';
import { neutralizeLabels, Vault, VARIANT_NOTE, VARIANT_RE, type Finding } from './redact.js';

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

/** Độ sâu tối đa khi duyệt lược đồ tool; sâu hơn thì ném lỗi rõ ràng (proxy biến lỗi thành chặn, không treo, không tràn stack). */
const MAX_DEPTH = 256;
/** Độ sâu tối đa của input tool_use khi phải duyệt bằng ngăn xếp tự quản. */
const MAX_INPUT_DEPTH = 100_000;

/**
 * Bộ xử lý dùng chung cho hai định dạng: che, và xử lý dữ liệu không tin cậy
 * (bỏ ký tự ẩn → vô hiệu nhãn giả → gỡ dòng chèn lệnh → che → bọc thẻ của phiên).
 */
function makeCtx() {
  const masked: Finding[] = [];
  const removed: Flag[] = [];
  let invisible = 0;
  const mask = (s: string) => {
    const r = vault.mask(s);
    masked.push(...r.findings);
    return r.text;
  };
  /** Bỏ ký tự ẩn, vô hiệu nhãn giả, gỡ dòng chèn lệnh, che; KHÔNG bọc (dùng cho mô tả tool). */
  const scrub = (s: string, source: string, ignore: readonly string[] = []) => {
    const inv = stripInvisible(s);
    const f = filterInjection(neutralizeLabels(inv.text), ignore);
    invisible += inv.count + f.invisible;
    removed.push(...f.removed.map((x) => ({ ...x, source })));
    return mask(f.text);
  };
  const untrusted = (s: string, source: string) => wrapUntrusted(scrub(s, source), source);
  /** Duyệt lược đồ/định nghĩa tool, quét mọi chuỗi (description, enum, default…); khóa của object giữ nguyên. */
  const scanSchema = (node: unknown, source: string, depth = 0): unknown => {
    if (depth > MAX_DEPTH) throw new Error(`Bark: lược đồ tool ${source} lồng quá ${MAX_DEPTH} tầng, đã chặn`);
    if (typeof node === 'string') return scrub(node, source, TOOL_DESC_IGNORE);
    if (Array.isArray(node)) return node.map((x) => scanSchema(x, source, depth + 1));
    if (isObj(node)) return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, scanSchema(v, source, depth + 1)]));
    return node;
  };
  /**
   * Che trong một giá trị JSON bất kỳ (input tool_use). Cách thường: che trên chuỗi JSON rồi parse lại.
   * JSON.stringify/parse đệ quy nên input lồng vài nghìn tầng làm tràn stack (RangeError) → chuyển sang duyệt bằng
   * ngăn xếp tự quản (che từng chuỗi, cả khóa); sâu quá MAX_INPUT_DEPTH thì ném lỗi rõ ràng (proxy chặn, không treo).
   */
  const maskJson = (v: unknown): unknown => {
    try {
      return JSON.parse(mask(JSON.stringify(v)));
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
    }
    const out: Obj = {};
    const stack: [unknown, Obj | unknown[], string | number, number][] = [[v, out, 'v', 0]];
    while (stack.length) {
      const [node, parent, key, depth] = stack.pop()!;
      if (depth > MAX_INPUT_DEPTH) throw new Error(`Bark: input tool_use lồng quá ${MAX_INPUT_DEPTH} tầng, không che được nên chặn`);
      const set = (x: unknown) => ((parent as Obj)[key as string] = x);
      if (typeof node === 'string') set(mask(node));
      else if (Array.isArray(node)) {
        const arr: unknown[] = new Array(node.length);
        set(arr);
        node.forEach((x, i) => stack.push([x, arr, i, depth + 1]));
      } else if (isObj(node)) {
        const o: Obj = {};
        set(o);
        for (const [k, x] of Object.entries(node)) {
          const mk = mask(k);
          o[mk] = null; // giữ thứ tự khóa, giá trị điền sau
          stack.push([x, o, mk, depth + 1]);
        }
      } else set(node);
    }
    return out.v;
  };
  return {
    masked,
    removed,
    get invisible() {
      return invisible;
    },
    mask,
    untrusted,
    scanSchema,
    maskJson,
  };
}

const toolName = (t: Obj, fn?: Obj): string => {
  const n = fn?.name ?? t.name;
  return `tool:${typeof n === 'string' ? n.replace(/["<>\n\r]/g, '') : '?'}`;
};

export type Transformed = { body: unknown; masked: Finding[]; removed: Flag[]; invisible: number };

/**
 * Biến đổi body JSON của Anthropic Messages API (không sửa bản gốc):
 * - `messages[].content`: chuỗi hoặc khối `text` → che; khối `tool_result` → bỏ ký tự ẩn, gỡ dòng chèn lệnh, che, bọc.
 * - `system`: chỉ che.
 * - `tools[].description` / `tools[].input_schema`: bỏ ký tự ẩn, gỡ dòng chèn lệnh (nguồn `tool:<tên>`), che; không bọc thẻ.
 * - Có dòng bị gỡ → thêm lời nhắc vào cuối `system` (giữ nguyên dạng chuỗi hay mảng khối).
 */
export function transformMessagesRequest(body: unknown): Transformed {
  const ctx = makeCtx();
  const { masked, removed, mask, untrusted } = ctx;
  if (!isObj(body)) return { body, masked, removed, invisible: 0 };
  const out: Obj = { ...body };

  // Định nghĩa tool (MCP server, skill…) cũng là dữ liệu không tin cậy: quét description và input_schema, không bọc thẻ.
  if (Array.isArray(body.tools)) {
    out.tools = body.tools.map((t) => {
      if (!isObj(t)) return t;
      const src = toolName(t);
      const r: Obj = { ...t };
      if (typeof t.description === 'string') r.description = ctx.scanSchema(t.description, src);
      if (t.input_schema !== undefined) r.input_schema = ctx.scanSchema(t.input_schema, src);
      return r;
    });
  }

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
          return { ...b, input: ctx.maskJson(b.input) };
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

  const notes = [
    ...(removed.length ? [warningFor([...new Set(removed.flatMap((f) => f.reasons))])] : []),
    ...(masked.some((f) => VARIANT_RE.test(f.placeholder)) ? [VARIANT_NOTE] : []),
  ];
  if (notes.length) {
    const warning = notes.join('\n\n');
    if (Array.isArray(out.system)) out.system = [...out.system, { type: 'text', text: warning }];
    else if (typeof out.system === 'string' && out.system) out.system = `${out.system}\n\n${warning}`;
    else out.system = warning;
  }
  return { body: out, masked, removed, invisible: ctx.invisible };
}

/**
 * Đổi nhãn về giá trị thật trong câu trả lời của mô hình (JSON hoặc SSE).
 * Giới hạn đã biết: với SSE, nhãn bị cắt đôi qua hai `content_block_delta` liên tiếp thì không được hoàn nguyên.
 */
export function restoreResponse(body: Buffer, contentType: string): Buffer {
  const ct = contentType.toLowerCase();
  if (!ct.includes('event-stream') && !ct.includes('json')) return body;
  // Byte không phải UTF-8 hợp lệ (ví dụ body gzip mà header vẫn ghi json) → trả nguyên, không giải mã/ghi lại làm hỏng dữ liệu.
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    return body;
  }
  if (!text.includes('⟦')) return body;
  if (ct.includes('event-stream')) return Buffer.from(restoreSse(text), 'utf8');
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
  // Giữ nguyên `\r` cuối dòng nếu stream dùng CRLF.
  return lines.map((l, i) => (parsed[i] === null ? l : `data: ${JSON.stringify(parsed[i])}${l.endsWith('\r') ? '\r' : ''}`)).join('\n');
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
 * - `tools[].function.description` / `parameters`: bỏ ký tự ẩn, gỡ dòng chèn lệnh (nguồn `tool:<tên>`), che; không bọc thẻ.
 * - Có dòng bị gỡ → thêm một message `system` cảnh báo ở đầu danh sách.
 */
export function transformChatRequest(body: unknown): Transformed {
  const ctx = makeCtx();
  const { masked, removed, mask, untrusted } = ctx;
  if (!isObj(body) || !Array.isArray(body.messages)) return { body, masked, removed, invisible: 0 };
  // Định nghĩa tool: `tools[].function.description` và `parameters` được quét như dữ liệu không tin cậy (không bọc thẻ).
  const tools = Array.isArray(body.tools)
    ? body.tools.map((t) => {
        if (!isObj(t) || !isObj(t.function)) return t;
        const fn = t.function;
        const src = toolName(t, fn);
        const f: Obj = { ...fn };
        if (typeof fn.description === 'string') f.description = ctx.scanSchema(fn.description, src);
        if (fn.parameters !== undefined) f.parameters = ctx.scanSchema(fn.parameters, src);
        return { ...t, function: f };
      })
    : undefined;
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
  if (masked.some((f) => VARIANT_RE.test(f.placeholder))) messages.unshift({ role: 'system', content: VARIANT_NOTE });
  if (removed.length) {
    messages.unshift({ role: 'system', content: warningFor([...new Set(removed.flatMap((f) => f.reasons))]) });
  }
  const out: Obj = { ...body, messages };
  if (tools) out.tools = tools;
  return { body: out, masked, removed, invisible: ctx.invisible };
}
