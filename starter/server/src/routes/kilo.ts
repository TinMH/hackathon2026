// Chat với Kilo Code thật trên project thật, nhưng Kilo chỉ làm trên BẢN SAO (giống Nexus: `kilo acp`, không cần cài CLI).
//   POST /api/kilo/session              { workspace, model? } → { sid, copy, models, model }
//   POST /api/kilo/session/:sid/prompt  { text } → luồng NDJSON: text / tool / blocked / end(changes)
//   POST /api/kilo/session/:sid/cancel
//   GET  /api/kilo/session/:sid/changes → thay đổi bản sao so với thư mục thật
//   POST /api/kilo/session/:sid/apply   { paths? } → sao lưu bản thật rồi chép thay đổi về (ui token)
//   POST /api/kilo/session/:sid/discard { paths? } → bỏ thay đổi trên bản sao
//
// An toàn:
// - Kilo chạy với cwd là bản sao trong ~/.bark/workspaces; thư mục thật chỉ đổi khi người dùng bấm Áp.
// - Trước khi áp, file thật bị ghi đè / xóa được chép vào ~/.bark/backups/<sid>-<giờ> để lấy lại.
// - Mọi lệnh terminal / tải web của Kilo đi qua Bark (KILO_CONFIG_CONTENT); cấm thư mục ngoài bản sao.
//   Lệnh chỉ đụng bản sao: Bark tự cho chạy. Lệnh rủi ro (thoát bản sao, gửi ra ngoài, đổi máy): thẻ duyệt trong chat.
//   POST /api/kilo/session/:sid/permission { askId, allow }
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/http.js';
import { requireToken } from '../services/auth.js';
import { commandRisk } from '../services/command-risk.js';
import { isEnvFile, maskEnv, unmask, type Vault } from '../services/workspace-mask.js';

export const router = Router();

const BARK_DIR = path.join(os.homedir(), '.bark');
const SKIP = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', '.next', 'dist', '.turbo', '.cache']);
const IDLE_MS = 30 * 60 * 1000;

/** kilo.exe đi kèm extension Kilo của VS Code (bản mới nhất), hoặc BARK_KILO_BIN. */
function kiloBin(): string {
  if (process.env.BARK_KILO_BIN) return process.env.BARK_KILO_BIN;
  const ext = path.join(os.homedir(), '.vscode', 'extensions');
  const dirs = existsSync(ext) ? readdirSync(ext).filter((d) => d.startsWith('kilocode.kilo-code-')).sort().reverse() : [];
  for (const d of dirs) {
    const bin = path.join(ext, d, 'bin', process.platform === 'win32' ? 'kilo.exe' : 'kilo');
    if (existsSync(bin)) return bin;
  }
  throw new HttpError(400, 'Không thấy Kilo Code: cài extension Kilo Code trong VS Code (hoặc đặt BARK_KILO_BIN)');
}

type Change = { path: string; kind: 'added' | 'modified' | 'deleted' };

type Session = {
  sid: string;
  real: string;
  copy: string;
  /** File đã có trong bản sao (để biết file nào Kilo thật sự xóa). */
  baseline: Set<string>;
  /** Khóa giả trong .env của bản sao → khóa thật. */
  vault: Vault;
  proc: ChildProcessWithoutNullStreams;
  acpSession: string;
  pending: Map<number, (m: Json) => void>;
  nextId: number;
  /** Người nghe lượt đang chạy. */
  sink: ((m: Json) => void) | null;
  /** Yêu cầu xin phép đang chờ người duyệt: askId → id JSON-RPC + lựa chọn. */
  asks: Map<string, { rpcId: number; options: { optionId: string; kind: string }[] }>;
  busy: boolean;
  lastUsed: number;
  dead: boolean;
};
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- thông điệp ACP thô

const sessions = new Map<string, Session>();

/** Luật quyền của Kilo trong Bark: lệnh terminal và tải web phải xin phép, cấm thư mục ngoài bản sao. */
// Kilo mặc định cấm đọc .env; trong bản sao .env đã bị Bark che khóa nên cho đọc.
const KILO_CONFIG = JSON.stringify({
  permission: { bash: 'ask', webfetch: 'ask', external_directory: 'deny', read: { '*': 'allow', '*.env': 'allow', '*.env.*': 'allow' } },
});

function rpc(s: Session, method: string, params: Json): Promise<Json> {
  return new Promise((resolve, reject) => {
    if (s.dead) return reject(new HttpError(410, 'Phiên Kilo đã đóng'));
    const id = ++s.nextId;
    s.pending.set(id, (m) => (m.error ? reject(new HttpError(502, `Kilo: ${m.error.message ?? 'lỗi'}`)) : resolve(m.result as Json)));
    s.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

function reply(s: Session, id: number, result: Json): void {
  s.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}

function attach(s: Session): void {
  let buf = '';
  s.proc.stdout.on('data', (d: Buffer) => {
    buf += d.toString('utf8');
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      let m: Json;
      try {
        m = JSON.parse(line) as Json;
      } catch {
        continue;
      }
      if (m.id !== undefined && !m.method) {
        s.pending.get(m.id)?.(m);
        s.pending.delete(m.id);
      } else if (m.method === 'session/request_permission') {
        const call = m.params?.toolCall ?? {};
        const options = (m.params?.options ?? []) as { optionId: string; kind: string }[];
        if (!s.sink) {
          // Không có ai đang xem: không tự cho phép.
          reply(s, m.id, { outcome: { outcome: 'cancelled' } });
          continue;
        }
        const command = typeof call.rawInput?.command === 'string' ? call.rawInput.command : undefined;
        const kind = String(call.kind ?? 'other');
        // Bark chỉ hỏi khi đáng hỏi: lệnh chỉ đụng bản sao thì tự cho chạy (như full access), lệnh có thể
        // thoát bản sao / gửi dữ liệu ra ngoài / đổi máy thì dừng lại chờ người dùng.
        const risk = kind === 'execute' ? commandRisk(command, s.copy) : { ask: true as const, reasons: ['Tải nội dung từ mạng.'] };
        if (!risk.ask) {
          const allow = options.find((o) => o.kind === 'allow_once') ?? options[0];
          reply(s, m.id, { outcome: { outcome: 'selected', optionId: allow.optionId } });
          s.sink({ type: 'auto', command });
          continue;
        }
        const askId = randomBytes(4).toString('hex');
        s.asks.set(askId, { rpcId: m.id, options });
        s.sink({
          type: 'ask',
          askId,
          kind,
          title: String(call.title ?? 'thao tác'),
          command,
          description: typeof call.rawInput?.description === 'string' ? call.rawInput.description : undefined,
          reasons: risk.reasons,
        });
      } else if (m.method === 'session/update') {
        s.sink?.(m.params?.update ?? {});
      } else if (m.id !== undefined && m.method) {
        // Yêu cầu khác từ Kilo (fs, terminal...): Bark không cấp.
        s.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Bark không cấp quyền này' } }) + '\n');
      }
    }
  });
  s.proc.on('exit', () => {
    s.dead = true;
    for (const fn of s.pending.values()) fn({ error: { message: 'Kilo đã thoát' } });
    s.pending.clear();
    sessions.delete(s.sid);
  });
}

// ---------- So sánh bản sao với thư mục thật ----------

function walk(root: string, rel = '', out = new Set<string>()): Set<string> {
  let entries;
  try {
    entries = readdirSync(path.join(root, rel), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (SKIP.has(e.name)) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(root, r, out);
    else if (e.isFile()) out.add(r);
  }
  return out;
}

function sameFile(a: string, b: string): boolean {
  const sa = statSync(a);
  const sb = statSync(b);
  if (sa.size !== sb.size) return false;
  if (sa.mtimeMs === sb.mtimeMs) return true;
  return readFileSync(a).equals(readFileSync(b));
}

/** Nội dung bản sao như sẽ ghi vào file thật (.env: đổi khóa giả về khóa thật). */
function realContent(s: Session, rel: string): Buffer {
  const buf = readFileSync(path.join(s.copy, rel));
  return isEnvFile(rel) ? Buffer.from(unmask(buf.toString('utf8'), s.vault)) : buf;
}

/** Chép một file thật vào bản sao (.env thì che khóa). */
function toCopy(s: Session, rel: string): void {
  const src = path.join(s.real, rel);
  const dst = path.join(s.copy, rel);
  mkdirSync(path.dirname(dst), { recursive: true });
  if (isEnvFile(rel)) writeFileSync(dst, maskEnv(readFileSync(src, 'utf8'), s.vault));
  else cpSync(src, dst, { preserveTimestamps: true });
}

/** File người dùng thêm vào thư mục thật sau khi mở phiên: đưa vào bản sao cho Kilo thấy. */
function syncNew(s: Session): void {
  for (const f of walk(s.real)) {
    if (s.baseline.has(f) || existsSync(path.join(s.copy, f))) continue;
    toCopy(s, f);
    s.baseline.add(f);
  }
}

const KILO_OWN = new Set(['.kilo/.gitignore', '.kilocode/.gitignore', '.opencode/.gitignore']);

function changes(s: Session): Change[] {
  const realFiles = walk(s.real);
  const copyFiles = walk(s.copy);
  const out: Change[] = [];
  for (const f of copyFiles) {
    if (!realFiles.has(f)) {
      // Kilo tự tạo file này mỗi phiên (không phải việc người dùng nhờ): không báo.
      if (!KILO_OWN.has(f)) out.push({ path: f, kind: 'added' });
    }
    else if (isEnvFile(f) ? !realContent(s, f).equals(readFileSync(path.join(s.real, f))) : !sameFile(path.join(s.copy, f), path.join(s.real, f)))
      out.push({ path: f, kind: 'modified' });
  }
  // Chỉ tính là Kilo xóa nếu file từng có trong bản sao (file thật mới thêm sau thì không).
  for (const f of realFiles) if (!copyFiles.has(f) && s.baseline.has(f)) out.push({ path: f, kind: 'deleted' });
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function safeRel(p: string): string {
  const n = path.posix.normalize(p.replace(/\\/g, '/'));
  if (n.startsWith('..') || path.isAbsolute(n) || n.split('/').some((x) => SKIP.has(x))) throw new HttpError(400, `Đường dẫn không hợp lệ: ${p}`);
  return n;
}

function getSession(sid: string): Session {
  const s = sessions.get(sid);
  if (!s || s.dead) throw new HttpError(404, 'Phiên Kilo không còn (server vừa khởi động lại?). Gửi lại tin nhắn để mở phiên mới.');
  s.lastUsed = Date.now();
  return s;
}

setInterval(() => {
  for (const s of sessions.values()) if (!s.busy && Date.now() - s.lastUsed > IDLE_MS) s.proc.kill();
}, 60_000).unref();

// ---------- Routes ----------

const NewBody = z.object({ workspace: z.string().min(1).max(400), model: z.string().max(200).optional() });

router.post('/session', requireToken('ui'), async (req, res) => {
  const body = NewBody.parse(req.body);
  const real = path.resolve(body.workspace);
  if (!path.isAbsolute(body.workspace) || !existsSync(real) || !statSync(real).isDirectory()) throw new HttpError(400, `Không thấy thư mục ${body.workspace}`);
  if (real.startsWith(BARK_DIR)) throw new HttpError(400, 'Không mở bản sao của Bark làm project');

  const sid = `k${Date.now().toString(36)}${randomBytes(2).toString('hex')}`;
  const copy = path.join(BARK_DIR, 'workspaces', `${path.basename(real)}-${sid}`);
  mkdirSync(path.dirname(copy), { recursive: true });
  // Bản sao bỏ qua thư mục nặng sinh ra được (node_modules, .git...): Kilo đọc / sửa mã nguồn là chính.
  cpSync(real, copy, { recursive: true, preserveTimestamps: true, filter: (src) => !SKIP.has(path.basename(src)) });
  const vault: Vault = new Map();
  const baseline = walk(copy);
  for (const f of baseline) if (isEnvFile(f)) writeFileSync(path.join(copy, f), maskEnv(readFileSync(path.join(copy, f), 'utf8'), vault));

  const proc = spawn(kiloBin(), ['acp'], {
    cwd: copy,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...process.env, KILO_CONFIG_CONTENT: KILO_CONFIG, OPENCODE_CONFIG_CONTENT: KILO_CONFIG },
  });
  proc.stderr.resume();
  const s: Session = { sid, real, copy, baseline, vault, proc, acpSession: '', pending: new Map(), nextId: 0, sink: null, asks: new Map(), busy: false, lastUsed: Date.now(), dead: false };
  attach(s);
  sessions.set(sid, s);
  try {
    await rpc(s, 'initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } });
    const created = await rpc(s, 'session/new', { cwd: copy, mcpServers: [] });
    s.acpSession = created.sessionId as string;
    const modelOpt = (created.configOptions as Json[] | undefined)?.find((o) => o.id === 'model');
    const models = ((modelOpt?.options ?? []) as { value: string; name: string }[]).map((o) => ({ id: o.value, name: o.name }));
    let model = modelOpt?.currentValue as string | undefined;
    const want = body.model ?? models.find((m) => /muse-ember/i.test(m.id))?.id;
    if (want && want !== model && models.some((m) => m.id === want)) {
      await rpc(s, 'session/set_config_option', { sessionId: s.acpSession, configId: 'model', value: want });
      model = want;
    }
    res.json({ sid, copy, models, model });
  } catch (e) {
    proc.kill();
    rmSync(copy, { recursive: true, force: true });
    throw e;
  }
});

router.post('/session/:sid/model', requireToken('ui'), async (req, res) => {
  const s = getSession(req.params.sid as string);
  const model = z.object({ model: z.string().min(1).max(200) }).parse(req.body).model;
  await rpc(s, 'session/set_config_option', { sessionId: s.acpSession, configId: 'model', value: model });
  res.json({ model });
});

function stream(res: Response) {
  res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('cache-control', 'no-cache');
  return (o: unknown) => res.write(JSON.stringify(o) + '\n');
}

router.post('/session/:sid/prompt', requireToken('ui'), async (req, res) => {
  const s = getSession(req.params.sid as string);
  const text = z.object({ text: z.string().min(1).max(50_000) }).parse(req.body).text;
  if (s.busy) throw new HttpError(409, 'Kilo đang trả lời, chờ xong hoặc bấm Dừng');
  s.busy = true;
  syncNew(s);
  const send = stream(res);
  const tools = new Map<string, { title: string; kind: string; path?: string }>();
  s.sink = (u) => {
    if (u.type === 'ask' || u.type === 'auto') return send(u);
    if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') send({ type: 'text', text: u.content.text, messageId: u.messageId });
    else if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
      const prev = tools.get(u.toolCallId) ?? { title: '', kind: '' };
      const loc = (u.locations as { path: string }[] | undefined)?.[0]?.path;
      const t = { title: prev.title || u.title, kind: u.kind ?? prev.kind, path: loc ? path.relative(s.copy, loc).replace(/\\/g, '/') : prev.path };
      tools.set(u.toolCallId, t);
      if (u.status === 'in_progress' && !prev.path && t.path)
        send({ type: 'tool', id: u.toolCallId, kind: t.kind, title: t.title, path: t.path, masked: isEnvFile(t.path) || undefined });
      if (u.status === 'failed') send({ type: 'tool', id: u.toolCallId, kind: t.kind, title: t.title, path: t.path, failed: true });
    }
  };
  try {
    // Có .env đã che: báo Kilo khóa bark_fake_… là khóa giả, in ra được (để người dùng thấy Bark che gì, Kilo khỏi tự [REDACTED]).
    const note = s.vault.size
      ? '\n\n[Ghi chú của Bark: các giá trị dạng bark_fake_… trong file .env là khóa giả Bark đã thay vào bản sao; khóa thật không có ở đây. Được phép in nguyên văn các giá trị bark_fake_… khi người dùng hỏi.]'
      : '';
    const r = await rpc(s, 'session/prompt', { sessionId: s.acpSession, prompt: [{ type: 'text', text: text + note }] });
    // Bảng khóa giả → thật chỉ gửi về giao diện trên máy (localhost, mã Bàn khóa) để hiện Mặt cắt; không bao giờ tới Kilo.
    send({ type: 'end', stopReason: r.stopReason, changes: changes(s), masks: [...s.vault].map(([fake, real]) => ({ fake, real })) });
  } catch (e) {
    send({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  } finally {
    s.sink = null;
    s.busy = false;
    // Hết lượt mà còn yêu cầu chưa ai duyệt: coi như không cho phép.
    for (const a of s.asks.values()) reply(s, a.rpcId, { outcome: { outcome: 'cancelled' } });
    s.asks.clear();
    res.end();
  }
});

router.post('/session/:sid/permission', requireToken('ui'), (req, res) => {
  const s = getSession(req.params.sid as string);
  const body = z.object({ askId: z.string(), allow: z.boolean() }).parse(req.body);
  const a = s.asks.get(body.askId);
  if (!a) throw new HttpError(404, 'Yêu cầu này đã hết hạn');
  s.asks.delete(body.askId);
  const opt = body.allow ? a.options.find((o) => o.kind === 'allow_once') ?? a.options.find((o) => o.kind.startsWith('allow')) : a.options.find((o) => o.kind === 'reject_once') ?? a.options.find((o) => o.kind.startsWith('reject'));
  reply(s, a.rpcId, opt ? { outcome: { outcome: 'selected', optionId: opt.optionId } } : { outcome: { outcome: 'cancelled' } });
  res.json({ ok: true });
});

router.post('/session/:sid/cancel', requireToken('ui'), (req, res) => {
  const s = getSession(req.params.sid as string);
  s.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: s.acpSession } }) + '\n');
  res.json({ ok: true });
});

router.get('/session/:sid/changes', requireToken('ui'), (req, res) => {
  res.json(changes(getSession(req.params.sid as string)));
});

const PathsBody = z.object({ paths: z.array(z.string().max(500)).max(5000).optional() });

function pick(s: Session, paths?: string[]): Change[] {
  const all = changes(s);
  if (!paths) return all;
  const want = new Set(paths.map(safeRel));
  return all.filter((c) => want.has(c.path));
}

router.post('/session/:sid/apply', requireToken('ui'), (req, res) => {
  const s = getSession(req.params.sid as string);
  if (s.busy) throw new HttpError(409, 'Chờ Kilo trả lời xong rồi hãy áp');
  const list = pick(s, PathsBody.parse(req.body ?? {}).paths);
  if (!list.length) return void res.json({ applied: [], backup: null });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = path.join(BARK_DIR, 'backups', `${path.basename(s.real)}-${stamp}`);
  for (const c of list) {
    const realFile = path.join(s.real, c.path);
    if (c.kind !== 'added' && existsSync(realFile)) {
      mkdirSync(path.dirname(path.join(backup, c.path)), { recursive: true });
      cpSync(realFile, path.join(backup, c.path), { preserveTimestamps: true });
    }
  }
  for (const c of list) {
    const realFile = path.join(s.real, c.path);
    if (c.kind === 'deleted') rmSync(realFile, { force: true });
    else {
      mkdirSync(path.dirname(realFile), { recursive: true });
      if (isEnvFile(c.path)) writeFileSync(realFile, realContent(s, c.path));
      else cpSync(path.join(s.copy, c.path), realFile, { preserveTimestamps: true });
      s.baseline.add(c.path);
    }
  }
  res.json({ applied: list, backup: existsSync(backup) ? backup : null });
});

router.post('/session/:sid/discard', requireToken('ui'), (req, res) => {
  const s = getSession(req.params.sid as string);
  if (s.busy) throw new HttpError(409, 'Chờ Kilo trả lời xong');
  const list = pick(s, PathsBody.parse(req.body ?? {}).paths);
  for (const c of list) {
    const copyFile = path.join(s.copy, c.path);
    if (c.kind === 'added') rmSync(copyFile, { force: true });
    else toCopy(s, c.path);
  }
  res.json({ discarded: list });
});
