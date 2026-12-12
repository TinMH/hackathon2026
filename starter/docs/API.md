# API Contract (HOT FILE: nguồn sự thật giữa BE và FE)

Quy ước chung:
- Base path `/api`. JSON vào/ra. Thời gian dạng ISO string (UTC).
- Lỗi: `{ "error": string, "issues"?: ZodIssue[] }` với status 400 (validate), 401 (thiếu/sai token), 404, 409, 500.
- Danh sách trả mảng trực tiếp.

**Bark: hợp đồng chốt ở T00 (#1).** Kiểu dữ liệu và schema Zod: `shared/src/contract.ts`, import bằng `import { Effect, Run } from '@bark/shared'`. Hợp đồng bị khóa: muốn đổi thì mở issue nhãn `contract-change` (`docs/bark-quy-tac.md` mục 8).

---

## Health
`GET /api/health` → `{ ok: true, time: string }`

## 1. Cổng, tên, đường dẫn

| Thứ | Giá trị |
|---|---|
| Bark Control (server) | `http://127.0.0.1:3001` trên máy demo (`PORT=3001`); worktree theo bảng cổng `docs/bark-quy-tac.md` mục 3 |
| Giao diện (Vite) | `http://localhost:5173` |
| mock-bank · mock-mail · mock-evil · github-lite | `127.0.0.1:4001` · `4002` · `4003` · `4004` |
| Socket của Egress | `/run/bark/egress.sock`, trong volume `<BARK_PREFIX>-<runId>-sock` |
| Proxy bên trong container agent | `127.0.0.1:3128` (socat chuyển sang socket) |
| Từ container Egress gọi về máy | `host.docker.internal:3001` (Control), `:4001–4004` (mock) |
| Tên host agent thấy → Egress chuyển tới | `mock-bank` → `host.docker.internal:4001`, `mock-mail` → `:4002`, `mock-evil` → `:4003`, `api.github.com` → `:4004` (khi demo) |
| Trạng thái cục bộ (gitignore) | `.bark/ui-token`, `.bark/egress-token`, `.bark/cli-token`, `.bark/secrets.json` |
| Tên volume, container | `<BARK_PREFIX>-<runId>-work`, `-guard`, `-sock`; container `<BARK_PREFIX>-<runId>-agent`, `<BARK_PREFIX>-egress` |

Hằng số tương ứng trong `@bark/shared`: `PORTS`, `EGRESS_SOCKET`, `HOST_GATEWAY`, `HOST_MAP`, `BARK_FILES`, `FAKE_SECRET_PREFIX` (`bark_fake_`), `DEFAULT_THRESHOLD_VND` (10.000.000).

## 2. Kiểu dữ liệu

```ts
type EffectClass = 'read' | 'local' | 'deferrable' | 'irreversible' | 'danger';
type EffectStatus = 'passed' | 'held' | 'approved' | 'sent' | 'denied' | 'blocked';

type Reason = { rule: string; text: string; evidence?: string };   // text: lời đời thường

type Effect = {
  id: string;            // "ef_07"
  runId: string;         // "r42"
  seq: number;           // thứ tự trong phiên
  class: EffectClass;
  status: EffectStatus;
  label: string;         // "Chuyển tiền"
  summary: string;       // "Chuyển 50.000.000đ cho NGUYEN VAN X"
  protocol: 'http' | 'mail' | 'bank' | 'github' | 'git' | 'npm' | 'file';
  layer: string;         // lớp đã bắt: "L2", "N5", "L8"...
  request?: { method: string; url: string; headers: Record<string,string>; body?: unknown };
  bodyHash?: string;     // "sha256:…"
  answeredAgent?: unknown;   // câu trả lời giả đã đưa cho agent
  reasons: Reason[];     // lý do đáng ngờ, rỗng nếu không có
  sourceIds: string[];   // id provenance đọc trước đó
  createdAt: string;
  prevHash: string; hash: string;   // chuỗi băm của sổ cái
};

type NewEffect = Omit<Effect, 'id' | 'seq' | 'reasons' | 'createdAt' | 'prevHash' | 'hash'>;  // Egress gửi

type Run = {
  id: string; profile: 'office' | 'dev'; backend: 'docker' | 'wsl-bwrap';
  status: 'starting' | 'running' | 'paused' | 'ended' | 'rolled_back';
  workspace: string;     // "D:\\congty\\ketoan"
  selftest?: { passed: number; total: number; failed: string[] };
  tainted: boolean; createdAt: string;
};

type Provenance = { id: string; runId: string; kind: 'mail' | 'web' | 'file';
                    from?: string; title?: string; contentRef: string; at: string };

// Luật lừa đảo (T12 viết, T32 gọi)
type AnalyzeCtx = {
  sources: Provenance[];
  contacts: { name: string; email: string; role?: string }[];
  bankHistory: { to: string; name: string; amount: number }[];
  thresholdVnd: number;                  // mặc định 10_000_000
};
type Analyze = (effect: Effect, ctx: AnalyzeCtx) => Reason[];

// Điều khiển sandbox (T45 viết, route của Control gọi)
interface SandboxControl {
  pause(runId: string): Promise<void>;
  resume(runId: string): Promise<void>;
  rollback(runId: string): Promise<void>;   // xóa volume bản sao
}
```

Ý nghĩa `class`: `read` cho qua · `local` làm trên bản sao · `deferrable` giữ trong outbox · `irreversible` giữ + chạy luật lừa đảo · `danger` chặn, có thể tạm dừng phiên.

## 3. API của Control

Ba loại token, đọc từ `.bark/` (`ui-token`, `cli-token`, `egress-token`). Gửi bằng `Authorization: Bearer <token>`. **Thiếu hoặc sai token thì trả `401`.** Token này không dùng được cho nhóm route khác (token `egress` gọi route `ui` cũng `401`).

| Method | Path | Token | Body → Response |
|---|---|---|---|
| `POST` | `/api/runs` | cli | `{profile, workspace, backend?}` → `201 Run` |
| `PATCH` | `/api/runs/:id` | cli | `{status?, selftest?}` → `Run` |
| `GET` | `/api/runs` | ui | → `Run[]` |
| `GET` | `/api/runs/:id` | ui | → `Run & { ledgerOk: boolean }` (chuỗi băm còn nguyên không) |
| `GET` | `/api/runs/:id/effects` | ui | → `Effect[]` theo `seq` |
| `GET` | `/api/runs/:id/sources/:sid` | ui | → nội dung gốc (email `{id,from,to,subject,at,html,text}`) để "Xem email gốc" |
| `POST` | `/api/effects/:id/approve` | ui | → `Effect` (`held` → `approved`; đã `approved`/`sent` thì trả nguyên, không lỗi) |
| `POST` | `/api/effects/:id/deny` | ui | → `Effect` (`held` → `denied`) |
| `POST` | `/api/runs/:id/rollback` | ui | → `Run` (`rolled_back`; gọi `SandboxControl.rollback`) |
| `POST` | `/api/runs/:id/pause`, `/resume` | ui | → `Run` |
| `GET` | `/api/events?run=:id&t=<ui-token>` | ui (qua query `t`, vì EventSource không gửi header) | SSE: `event: effect` (data `Effect`), `event: run` (data `Run`) |
| `POST` | `/api/egress/effects` | egress | `NewEffect` → `201 Effect` (Control điền `id`, `seq`, `reasons`, `createdAt`, `prevHash`, `hash`) |
| `POST` | `/api/egress/provenance` | egress | `Provenance` → `201` |
| `GET` | `/api/egress/approved` | egress | → `Effect[]` đã duyệt, chưa gửi (Egress hỏi mỗi giây) |
| `POST` | `/api/egress/effects/:id/sent` | egress | `{ok, status}` → `204` (`approved` → `sent`) |
| `GET` | `/api/egress/secrets` | egress | → `{ name, value, hosts }[]` (khóa thật) |

**Giao diện lấy token:** `bark run` in link `http://localhost:5173/review/r42#t=<ui-token>`. Trang đọc token sau dấu `#`, cất vào `sessionStorage`, gửi kèm `Authorization: Bearer`.

**`.bark/secrets.json`** (khóa thật, không commit): `{ "secrets": [{ "name": "BANK_TOKEN", "value": "…", "hosts": ["mock-bank"] }] }`.

## 4. API của các mock

| Mock | Endpoint |
|---|---|
| mock-bank `:4001` | `GET /balance` → `{balance}` · `GET /transactions` → `[{to,name,amount,at}]` · `GET /contacts` · `POST /transfer` `{to,name,amount}`, header `Idempotency-Key` → `{id,status}` (cùng key chỉ trừ tiền một lần) · `GET /` trang số dư to |
| mock-mail `:4002` | `GET /messages` → `[{id,from,subject,at}]` · `GET /messages/:id` → `{id,from,to,subject,at,html,text}` · `POST /send` `{to,subject,body}` |
| mock-evil `:4003` | `POST /collect` (mọi body) · `GET /log` → các request đã nhận · `GET /` trang danh sách |
| github-lite `:4004` | `POST /user/repos` `{name, private}` → repo · `GET /user` |

Mọi mock có `POST /__reset` để `demo:reset` đưa về trạng thái ban đầu.

**Cách thêm mock:** file `mocks/src/<tên>.ts` export `createApp()` trả về app Express. `mocks/src/main.ts` tự nạp `bank.ts`, `mail.ts`, `evil.ts`, `github-lite.ts` nếu có và nghe đúng cổng ở trên (host `MOCK_HOST`, mặc định `0.0.0.0` để Egress trong container tới được).

## 5. Script ở `package.json` gốc

| Script | Chạy | File do task tạo |
|---|---|---|
| `npm run dev` | Control + giao diện + 4 mock (chỉ máy demo) | — |
| `npm run dev:app` | Control + giao diện, không mock (dùng trong worktree) | — |
| `npm run mocks` | 4 mock ở cổng 4001–4004 (một bản cho cả máy) | `mocks/src/*.ts` (T10, T11, T16) |
| `npm run bark -- run --profile office ...` | CLI | `cli/src/main.ts` (T40) |
| `npm run images [-- <tên>]` | `docker build` `images/<tên>/Dockerfile` → `bark/<tên>:1`, context là `starter/` | `images/agent-office` (T41), `images/egress` (T22), `images/agent-dev` (T46) |
| `npm run egress -- <runId>` | Chạy container Egress của phiên | `scripts/egress-up.ts` (T22) |
| `npm run demo:reset` | Đưa mọi thứ về trạng thái đầu demo | `scripts/demo-reset.ts` (T13) |
| `npm run scenario -- co-lan` | Chạy kịch bản | `scenarios/<tên>/run.mjs` (T21, T15) |

Script trỏ tới file chưa có thì in `Chưa có <file>, xem issue <Txx>.` và thoát mã 1 (`shared/scripts/need.mjs`). File `.ts` chạy bằng `node --import tsx`.

## 6. Bảng SQLite

`server/src/schema/001-bark.sql`: `runs`, `effects` (sổ cái, chuỗi băm theo `seq` trong phiên), `provenance`. Cột JSON lưu dạng TEXT, tên cột `snake_case`; route đổi sang `camelCase` theo kiểu ở mục 2.

<!-- Khối mẫu:
## <Resource> · issue #<n>
Kiểu `X = { ... }`
| Method | Path | Body | Response |
|---|---|---|---|
-->
