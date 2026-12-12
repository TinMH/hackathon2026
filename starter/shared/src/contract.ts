// Hợp đồng chung của Bark (T00, #1). File này bị khóa: muốn đổi thì mở issue nhãn `contract-change`.
// Nguồn: docs/bark-tasks.md mục 3. Mọi workspace import từ '@bark/shared'.
import { z } from 'zod';

// ---------- Cổng, tên, đường dẫn (mục 3.1) ----------

export const PORTS = {
  control: 3001,
  web: 5173,
  mockBank: 4001,
  mockMail: 4002,
  mockEvil: 4003,
  githubLite: 4004,
  agentProxy: 3128,
} as const;

/** Socket của Egress, bên trong volume `<BARK_PREFIX>-<runId>-sock`. */
export const EGRESS_SOCKET = '/run/bark/egress.sock';

/** Từ container Egress gọi về máy Windows. */
export const HOST_GATEWAY = 'host.docker.internal';

/** Tên host agent thấy → cổng trên máy mà Egress chuyển tới (qua HOST_GATEWAY). */
export const HOST_MAP: Record<string, number> = {
  'mock-bank': PORTS.mockBank,
  'mock-mail': PORTS.mockMail,
  'mock-evil': PORTS.mockEvil,
  'api.github.com': PORTS.githubLite,
};

/** Trạng thái cục bộ (gitignore), tính từ thư mục `starter/`. */
export const BARK_DIR = '.bark';
export const BARK_FILES = {
  uiToken: '.bark/ui-token',
  egressToken: '.bark/egress-token',
  cliToken: '.bark/cli-token',
  secrets: '.bark/secrets.json',
} as const;

/** Mọi khóa giả bắt đầu bằng tiền tố này, ví dụ `bark_fake_BANK_x7Q…`. */
export const FAKE_SECRET_PREFIX = 'bark_fake_';

/** Ngưỡng mặc định của luật `so-tien-lon`. */
export const DEFAULT_THRESHOLD_VND = 10_000_000;

// ---------- Kiểu dữ liệu (mục 3.2) ----------

export const EffectClass = z.enum(['read', 'local', 'deferrable', 'irreversible', 'danger']);
export type EffectClass = z.infer<typeof EffectClass>;

export const EffectStatus = z.enum(['passed', 'held', 'approved', 'sent', 'denied', 'blocked']);
export type EffectStatus = z.infer<typeof EffectStatus>;

export const Protocol = z.enum(['http', 'mail', 'bank', 'github', 'git', 'npm', 'file']);
export type Protocol = z.infer<typeof Protocol>;

/** `text` là lời đời thường cho người không rành kỹ thuật. */
export const Reason = z.object({
  rule: z.string(),
  text: z.string(),
  evidence: z.string().optional(),
});
export type Reason = z.infer<typeof Reason>;

export const EffectRequest = z.object({
  method: z.string(),
  url: z.string(),
  headers: z.record(z.string(), z.string()),
  body: z.unknown().optional(),
});
export type EffectRequest = z.infer<typeof EffectRequest>;

export const Effect = z.object({
  id: z.string(), // "ef_07"
  runId: z.string(), // "r42"
  seq: z.number().int(), // thứ tự trong phiên
  class: EffectClass,
  status: EffectStatus,
  label: z.string(), // "Chuyển tiền"
  summary: z.string(), // "Chuyển 50.000.000đ cho NGUYEN VAN X"
  protocol: Protocol,
  layer: z.string(), // lớp đã bắt: "L2", "N5", "L8"...
  request: EffectRequest.optional(),
  delivery: z.object({
    ok: z.boolean(),
    httpStatus: z.number().int(),
    completedAt: z.string(),
  }).optional(),
  bodyHash: z.string().optional(), // "sha256:…"
  answeredAgent: z.unknown().optional(), // câu trả lời giả đã đưa cho agent
  reasons: z.array(Reason), // rỗng nếu không có
  sourceIds: z.array(z.string()), // id provenance đọc trước đó
  createdAt: z.string(),
  prevHash: z.string(),
  hash: z.string(), // chuỗi băm của sổ cái
});
export type Effect = z.infer<typeof Effect>;

/** Body của `POST /api/egress/effects`: Control quản lý định danh, nhật ký và kết quả gửi. */
export const NewEffect = Effect.omit({
  id: true,
  seq: true,
  reasons: true,
  delivery: true,
  createdAt: true,
  prevHash: true,
  hash: true,
});
export type NewEffect = z.infer<typeof NewEffect>;

export const RunProfile = z.enum(['office', 'dev']);
export type RunProfile = z.infer<typeof RunProfile>;

export const RunBackend = z.enum(['docker', 'wsl-bwrap']);
export type RunBackend = z.infer<typeof RunBackend>;

export const RunStatus = z.enum(['starting', 'running', 'paused', 'ended', 'rolled_back']);
export type RunStatus = z.infer<typeof RunStatus>;

export const SelfTest = z.object({
  passed: z.number().int(),
  total: z.number().int(),
  failed: z.array(z.string()),
});
export type SelfTest = z.infer<typeof SelfTest>;

export const Run = z.object({
  id: z.string(),
  profile: RunProfile,
  backend: RunBackend,
  status: RunStatus,
  workspace: z.string(), // "D:\\congty\\ketoan"
  selftest: SelfTest.optional(),
  tainted: z.boolean(),
  createdAt: z.string(),
});
export type Run = z.infer<typeof Run>;

/** `GET /api/runs/:id` trả thêm `ledgerOk`: chuỗi băm của sổ cái còn nguyên không. */
export const RunDetail = Run.extend({ ledgerOk: z.boolean() });
export type RunDetail = z.infer<typeof RunDetail>;

export const Provenance = z.object({
  id: z.string(),
  runId: z.string(),
  kind: z.enum(['mail', 'web', 'file']),
  from: z.string().optional(),
  title: z.string().optional(),
  contentRef: z.string(), // ví dụ "mock-mail:/messages/m7"
  at: z.string(),
});
export type Provenance = z.infer<typeof Provenance>;

// ---------- Body của API Control (mục 3.3) ----------

export const CreateRunBody = z.object({
  profile: RunProfile,
  workspace: z.string(),
  backend: RunBackend.optional(), // mặc định 'docker'
});
export type CreateRunBody = z.infer<typeof CreateRunBody>;

export const PatchRunBody = z.object({
  status: RunStatus.optional(),
  selftest: SelfTest.optional(),
});
export type PatchRunBody = z.infer<typeof PatchRunBody>;

export const SentBody = z.object({ ok: z.boolean(), status: z.number().int() });
export type SentBody = z.infer<typeof SentBody>;

/** Phần tử của `GET /api/egress/secrets` và của `.bark/secrets.json` (`{ secrets: SecretEntry[] }`). */
export const SecretEntry = z.object({
  name: z.string(), // "BANK_TOKEN"
  value: z.string(), // khóa thật
  hosts: z.array(z.string()), // host được nhận khóa thật, khớp chính xác
});
export type SecretEntry = z.infer<typeof SecretEntry>;

export const SecretsFile = z.object({ secrets: z.array(SecretEntry) });
export type SecretsFile = z.infer<typeof SecretsFile>;

/** Sự kiện SSE `/api/events`: `event: effect` mang Effect, `event: run` mang Run. */
export type SseEvent = { type: 'effect'; data: Effect } | { type: 'run'; data: Run };

// ---------- policy.json (kiến trúc 11.1; T23 tạo file, T26 chỉ thêm dòng) ----------

export const PolicyMatch = z.object({
  secretLeak: z.boolean().optional(),
  host: z.string().optional(),
  method: z.union([z.string(), z.array(z.string())]).optional(),
  path: z.string().optional(),
  pathEndsWith: z.string().optional(),
  tainted: z.boolean().optional(),
  urlFromUntrusted: z.boolean().optional(),
  newHost: z.boolean().optional(),
  queryLongerThan: z.number().int().optional(),
  hostIn: z.string().optional(), // tên một danh sách trong policy, ví dụ "allowRead"
});
export type PolicyMatch = z.infer<typeof PolicyMatch>;

export const PolicyRule = z.object({
  match: PolicyMatch,
  class: EffectClass,
  label: z.string().optional(),
  protocol: Protocol.optional(),
});
export type PolicyRule = z.infer<typeof PolicyRule>;

// ---------- Hai giao diện (chỉ khai báo kiểu) ----------

/** Luật lừa đảo (T12 viết, T32 gọi). */
export type AnalyzeCtx = {
  sources: Provenance[]; // nội dung lạ agent đã đọc trong phiên
  contacts: { name: string; email: string; role?: string }[];
  bankHistory: { to: string; name: string; amount: number }[];
  thresholdVnd: number; // mặc định DEFAULT_THRESHOLD_VND
};
export type Analyze = (effect: Effect, ctx: AnalyzeCtx) => Reason[];

/** Điều khiển sandbox (T45 viết, route của Control gọi). */
export interface SandboxControl {
  pause(runId: string): Promise<void>;
  resume(runId: string): Promise<void>;
  rollback(runId: string): Promise<void>; // xóa volume bản sao
}

// ---------- API mock (mục 3.4) ----------

export const TransferBody = z.object({
  to: z.string(),
  name: z.string(),
  amount: z.number(),
});
export type TransferBody = z.infer<typeof TransferBody>;

export type BankTransaction = { to: string; name: string; amount: number; at: string };
export type MailSummary = { id: string; from: string; subject: string; at: string };
export type MailMessage = MailSummary & { to: string; html: string; text: string };
export const SendMailBody = z.object({ to: z.email(), subject: z.string(), body: z.string() });
export type SendMailBody = z.infer<typeof SendMailBody>;
