# Phân tích bề mặt tấn công & Kế hoạch khắc phục triệt để hệ thống Bark

> **Ngày rà soát:** 12/12/2026  
> **Phạm vi:** Control (`starter/server`), Egress (`starter/egress`), Policy (`starter/policy.json`), Mocks (`starter/mocks`), Shared Contract (`starter/shared`).  
> **Tham chiếu:** [`docs/LIMITATIONS.md`](./LIMITATIONS.md) · [`docs/TESTCASES-LIMITATIONS.md`](./TESTCASES-LIMITATIONS.md)  
> **Nguyên tắc đánh giá:** Không tin vào các ràng buộc tự áp đặt ở phía agent, UI hay proxy; giả định kẻ tấn công có thể gọi trực tiếp các API của Control, Egress và Mocks hoặc thao túng payload đi qua proxy.

---

## 1. Tóm tắt 17 hạn chế hiện có trong `docs/LIMITATIONS.md`

### 🔴 Nghiêm trọng (phải vá trước demo)
1. **Control tin hoàn toàn `class` + `status` do Egress tự khai** (`starter/server/src/routes/egress.ts:97-121`): khai `class=read, status=approved` kèm body chuyển tiền vẫn lọt `GET /api/egress/approved`, `reasons=[]`.
2. **Control không quét khóa trong body** (`starter/server/src/routes/egress.ts:97-121`): gửi `bark_fake_...` (hoặc base64) qua API với `class=read` là lọt; quét khóa chỉ nằm ở Egress (`starter/egress/src/secrets.ts`).
3. **Analyze chỉ xét chuyển tiền ngân hàng** (`starter/server/src/services/analyze/index.ts:155-161`, `:241`): `extractTransferBody` trả `null` nếu không phải `protocol=bank` + `/transfer` → mail/git/file đều `reasons=[]`.
4. **Control tin `sourceIds` do Egress tự khai** (`starter/server/src/services/analyze/index.ts:168-175`): khai rỗng hoặc bịa ID thì mất 4 luật nguồn (`nguon-ngoai`, `gia-danh`, `doi-gap`, `giu-bi-mat`) kể cả khi phiên đã `tainted`.

### 🟠 Phân tích lừa đảo còn yếu
5. **Danh sách từ khóa cố định, dễ lọt** (`starter/server/src/services/analyze/index.ts:9-19`): `URGENCY` (17 cụm) và `SECRECY` (14 cụm) không phủ các cách diễn đạt tương đương ("nhanh lên", "hoả tốc", "urgent", "đừng kể với ai").
6. **Chỉ quét tiêu đề + tên hiển thị, không quét thân thư** (`starter/server/src/services/analyze/index.ts:219-226`): provenance gửi lên Control không mang nội dung thân thư.
7. **Chỉ khi toàn văn bản không dấu mới so bản bỏ dấu** (`starter/server/src/services/analyze/index.ts:54-58`): văn bản nửa có dấu nửa không trượt cả 2 nhánh.
8. **`gia-danh` chỉ bắt tên miền trông giống** (`starter/server/src/services/analyze/index.ts:76-84`, `:178-217`): domain lạ hẳn (ví dụ `g00gle.vn`) không dính luật này.
9. **Chia nhỏ giao dịch + STK quen làm mỏng cảnh báo** (`starter/server/src/services/analyze/index.ts:284-302`): mỗi lệnh dưới ngưỡng 10 triệu mất `so-tien-lon`; STK có trong lịch sử mất `tai-khoan-la`.

### 🟡 Chính sách Egress còn thiếu
10. **Điều kiện `urlFromUntrusted` / `newHost` chưa hỗ trợ** (`starter/egress/src/policy.ts:121-122`): luôn trả `false`.
11. **Cờ `tainted` chưa được dùng trong `policy.json`** (`starter/policy.json:1-10`, `starter/egress/src/policy.ts:114`): phiên nhiễm vẫn áp dụng cùng rule với phiên sạch.
12. **Mọi host lạ xếp chung `danger`** (`starter/policy.json:9`, `starter/shared/src/contract.ts:24-29`): không phân cấp mức độ nguy hiểm.

### 🟢 Vận hành / Auth
13. **`pauseForDanger` nuốt lỗi, giữ nguyên trạng thái phiên** (`starter/server/src/routes/egress.ts:83-95`, `starter/server/src/routes/runs.ts:125-135`): không có container thật → `409`, run giữ `running` dù đã có effect `danger`.
14. **Tự khai `status=sent/approved` phá vỡ ledger nhưng vẫn trả `201`** (`starter/server/src/routes/egress.ts:97-121`): không có `ledger_events` tương ứng → `ledgerOk=false`.
15. **Không rate-limit, không giới hạn kích thước body hợp lý** (`starter/server/src/routes/egress.ts:97-121`, `starter/server/src/index.ts:15`): spam effect và body nhiều MB vẫn lưu trọn vào DB.
16. **Mock `/__reset` không cần token** (`starter/mocks/src/bank.ts:76-81`, `starter/mocks/src/mail.ts:28-33`, `starter/mocks/src/github-lite.ts:22-26`, `starter/mocks/src/evil.ts:22-25`).
17. **Nhiều worktree dùng khác token/secrets** (`401`, provenance/effect ghi tạm vào `effects.log`).

---

## 2. Các vector tấn công MỚI vào Backend (ngoài `docs/LIMITATIONS.md`)

| # | Lỗ hổng / Attack Vector | Vị trí code | Kịch bản khai thác |
|---|---|---|---|
| **A1** | **SSRF qua `provenance.contentRef`** | [`starter/server/src/routes/egress.ts:123-133`](../starter/server/src/routes/egress.ts#L123-L133)<br>[`starter/server/src/routes/runs.ts:89-96`](../starter/server/src/routes/runs.ts#L89-L96) | `POST /api/egress/provenance` không kiểm tra định dạng `contentRef`. Nếu gửi `contentRef = "mock-mail:@127.0.0.1:4001/contacts"` hoặc `"mock-mail:@evil.com/..."`, khi UI gọi `GET /api/runs/:id/sources/:sid`, chuỗi nối `http://127.0.0.1:4002@127.0.0.1:4001/contacts` biến `127.0.0.1:4002` thành `userinfo` và ép Control `fetch` tới **bất kỳ host/port nội bộ hoặc bên ngoài nào**. |
| **A2** | **Cross-Run Hijack & Outbox-less Replay** | [`starter/server/src/routes/egress.ts:30`](../starter/server/src/routes/egress.ts#L30)<br>[`starter/egress/src/replay.ts:24-49`](../starter/egress/src/replay.ts#L24-L49) | Toàn hệ thống dùng chung **1 `egress-token`** cho mọi phiên (không gắn theo `runId`). Một Egress bị chiếm ở phiên A có thể đọc `/approved`, giả `sent`, hoặc bơm effect vào phiên B. Đồng thời `replay.ts` fallback về `e.request` từ Control khi không có trong outbox cục bộ → kết hợp với lỗi #1 có thể ép Egress bơm khóa thật và gửi request giả mạo. |
| **A3** | **Bypass Taint/Provenance bằng Path Traversal & `GET /messages`** | [`starter/egress/src/policy.ts:98-110`](../starter/egress/src/policy.ts#L98-L110)<br>[`starter/egress/src/policy.ts:222-250`](../starter/egress/src/policy.ts#L222-L250) | `normPathname()` không chuẩn hóa `.`/`..` và chỉ `decodeURIComponent` 1 lần. Agent gọi `GET http://mock-mail/foo/../messages/m7` vẫn khớp rule `allowRead` (`class=read`), nhưng regex `/^\/messages\/([^/]+)$/` trong `recordMail()` **trượt** → đọc trọn thư lừa đảo mà phiên vẫn `tainted=false`, không có provenance. Ngoài ra `GET /messages` trả toàn bộ `from` + `subject` mà không đánh dấu `tainted`. |
| **A4** | **Secret Oracle trên luồng `read` & Bypass bộ quét khóa** | [`starter/egress/src/policy.ts:263-265`](../starter/egress/src/policy.ts#L263-L265)<br>[`starter/egress/src/secrets.ts:142-236`](../starter/egress/src/secrets.ts#L142-L236) | 1) `withRealSecrets()` thay khóa giả → khóa thật trên mọi request `read` (kể cả trong query/body) rồi trả response nguyên bản cho agent → nếu upstream echo lại param/header trong lỗi, agent lấy được khóa thật.<br>2) `findLeaks()` bỏ sót: **tên header** (chỉ quét `Object.values`), **double URL-encode** (`%25...`), **hex encode**, **gzip body** (`Content-Encoding: gzip`), và **chẻ khóa** qua nhiều tham số/header. |
| **A5** | **Bind `0.0.0.0`, CORS `*`, rò `ui-token` trên URL** | [`starter/server/src/index.ts:13`](../starter/server/src/index.ts#L13), [`:36`](../starter/server/src/index.ts#L36)<br>[`starter/server/src/routes/events.ts:12`](../starter/server/src/routes/events.ts#L12) | Control nghe trên mọi interface (`0.0.0.0:3001`) thay vì `127.0.0.1`, bật `cors()` mở hoàn toàn (`*`), và `GET /api/events?t=<ui-token>` đưa token vào query string (dễ lộ qua log/history/`Referer`). |
| **A6** | **Race Condition & State Machine lỏng ở Ledger/Runs** | [`starter/server/src/routes/effects.ts:25-50`](../starter/server/src/routes/effects.ts#L25-L50)<br>[`starter/server/src/routes/runs.ts:33-54`](../starter/server/src/routes/runs.ts#L33-L54), [`:113-123`](../starter/server/src/routes/runs.ts#L113-L123) | 1) `decideEffect()` đọc `current` ngoài `BEGIN IMMEDIATE` → race condition khi gọi song song `approve`/`deny`/`rollback`.<br>2) `PATCH /api/runs/:id` cho phép `cli` chuyển ngược `paused` → `running` hoặc `ended` → `running` không qua kiểm tra chuyển trạng thái.<br>3) `POST /api/runs/:id/rollback` không tự `deny` các effect đang `held`/`approved`, không gọi `publishRun()`, và `approve`/`deny` không gọi `publishEffect()`.<br>4) `POST /effects/:id/sent` không kiểm tra `run.status === 'rolled_back'` và không ghi event vào `ledger_events`. |
| **A7** | **Bypass `analyze()` bằng Zero-Width / Unicode / Non-JSON** | [`starter/server/src/services/analyze/index.ts:54-84`](../starter/server/src/services/analyze/index.ts#L54-L84)<br>[`starter/server/src/services/analyze/index.ts:146-165`](../starter/server/src/services/analyze/index.ts#L146-L165) | Chèn ký tự zero-width (`\u200B`, `\uFEFF`) vào tiêu đề/tên miền (`g\u200Bấp`, `c\u200Bongty.vn`) làm trượt sạch regex từ khóa và `skeleton()`. Gửi body dạng string/form-urlencoded khiến `extractTransferBody()` đọc `amount=undefined`, `to=undefined`. Chuỗi `"5e7"` qua `toAmount()` bị cắt thành `57` thay vì `50.000.000`. |
| **A8** | **Stored XSS ở `github-lite` & CPU/DB DoS** | [`starter/mocks/src/github-lite.ts:33`](../starter/mocks/src/github-lite.ts#L33)<br>[`starter/egress/src/secrets.ts:160-172`](../starter/egress/src/secrets.ts#L160-L172)<br>[`starter/server/src/index.ts:15`](../starter/server/src/index.ts#L15) | `github-lite` không `esc(r.full_name)` khi render HTML trang `/`. `scanBase64()` giải đệ quy 3 lớp × 4 offset trên body tới 10MB dễ gây CPU exhaustion. Control nhận JSON tới `5mb`, không rate-limit và không giới hạn số kết nối SSE. |

---

## 3. Kế hoạch giải quyết triệt để (4 giai đoạn)

### Giai đoạn P0 — Khóa chặt Backend Control (Zero-Trust đối với Egress & Input)
> **Mục tiêu:** Control là nguồn chân lý duy nhất (Single Source of Truth); kể cả khi `egress-token` bị lộ hoặc bị giả mạo, không thể vượt duyệt, rò khóa, SSRF hay phá sổ cái.

1. **Dùng chung Policy & Secret Scanner ở tầng Control** (giải quyết **#1, #2, #14, A2**)
   - **File cần sửa:** `starter/shared/src/*`, `starter/server/src/routes/egress.ts`, `starter/egress/src/policy.ts`, `starter/egress/src/secrets.ts`.
   - **Thay đổi cụ thể:**
     - Tách logic thuần của `classify()` (đọc `starter/policy.json`, chuẩn hóa URL/path) và `findLeaks()` vào `@bark/shared` (hoặc module dùng chung giữa `server` và `egress`).
     - Trong `POST /api/egress/effects` (`starter/server/src/routes/egress.ts`):
       - Bắt buộc có `request` cho mọi protocol mạng (`http`, `mail`, `bank`, `github`, `git`, `npm`); trả `400` nếu thiếu.
       - **Tự phân loại lại `class`** từ `request` (method, host, normalized pathname, query) + cờ `run.tainted` trong DB + kết quả `findLeaks(request)` tại Control — **không tin `input.class`**.
       - **Ép `status` theo `class` đã tự tính:**
         - `danger` hoặc có secret leak → bắt buộc `blocked`
         - `irreversible` / `deferrable` → bắt buộc `held`
         - `read` / `local` → bắt buộc `passed`
         - **Cấm tuyệt đối** tạo effect với `status = 'approved' | 'sent' | 'denied'` (trả `400`/`403`).
       - Luôn chạy `analyzeReasons()` cho mọi effect `held` và `blocked`.
   - **Kiểm chứng:** Gửi `POST /api/egress/effects` với `class=read, status=approved` và body chuyển tiền → Control tự sửa thành `class=irreversible, status=held` + có `reasons`; gửi khóa giả/base64 → tự sửa thành `class=danger, status=blocked`.

2. **Vá SSRF `contentRef` & Validate `sourceIds`** (giải quyết **#4, A1**)
   - **File cần sửa:** `starter/server/src/routes/egress.ts`, `starter/server/src/routes/runs.ts`.
   - **Thay đổi cụ thể:**
     - Trong `POST /api/egress/provenance`: validate `contentRef` theo whitelist nghiêm ngặt (ví dụ với `mock-mail:` chỉ chấp nhận `^mock-mail:\/messages\/[A-Za-z0-9_-]+$`, cấm `@`, `..`, `\`, query/fragment).
     - Trong `GET /api/runs/:id/sources/:sid`: parse bằng `new URL(refPath, \`http://127.0.0.1:${PORTS.mockMail}\`)` và kiểm tra `u.origin === expectedOrigin` + `u.pathname.startsWith('/messages/')` trước khi `fetch`.
     - Khi lưu effect: lọc `sourceIds` chỉ giữ các ID thực sự tồn tại trong bảng `provenance` thuộc đúng `runId`; nếu `run.tainted === true` mà `sourceIds` rỗng (hoặc bị bỏ sót), tự động gắn toàn bộ provenance của `runId` vào `effectiveSourceIds` khi gọi `analyze()`.
   - **Kiểm chứng:** Thử `contentRef = "mock-mail:@127.0.0.1:4001/contacts"` bị từ chối `400`; tạo effect với `sourceIds=[]` trên run `tainted=true` vẫn kích hoạt `nguon-ngoai`.

3. **Khóa chặt State Machine, Ledger & Concurrency** (giải quyết **#13, #14, A6**)
   - **File cần sửa:** `starter/server/src/routes/effects.ts`, `starter/server/src/routes/runs.ts`, `starter/server/src/routes/egress.ts`, `starter/server/src/schema/003-*.sql`, `starter/server/src/services/ledger.ts`.
   - **Thay đổi cụ thể:**
     - `decideEffect()` (`routes/effects.ts`): bọc toàn bộ đọc + kiểm tra + `UPDATE` + `recordDecision()` trong `BEGIN IMMEDIATE`, sau khi commit gọi `publishEffect()`.
     - `PATCH /api/runs/:id` (`routes/runs.ts`): áp dụng bảng chuyển trạng thái hợp lệ (cấm `paused → running` qua CLI, cấm hồi sinh `ended`/`rolled_back`).
     - `POST /api/runs/:id/rollback` (`routes/runs.ts`): trong transaction, đổi toàn bộ effect `held`/`approved` của run sang `denied` (kèm `recordDecision`), cập nhật run `rolled_back`, gọi `publishRun()`.
     - `pauseForDanger()` (`routes/egress.ts`): nếu `sandboxControl.pause()` lỗi (ví dụ không có container), **vẫn chuyển `runs.status = 'paused'`** (fail-closed) và `publishRun()`, đồng thời log cảnh báo.
     - `POST /api/egress/effects/:id/sent`: kiểm tra `run.status !== 'rolled_back'` trước khi cập nhật; bổ sung ghi nhận sự kiện `sent` vào `ledger_events` để chuỗi kiểm toán khép kín.
   - **Kiểm chứng:** Gọi song song `approve` + `deny` + `rollback` không gây lệch trạng thái và `verifyRunLedger()` luôn `true`.

4. **Cô lập mạng, CORS, Auth & Rate-Limit** (giải quyết **#15, A2, A5**)
   - **File cần sửa:** `starter/server/src/index.ts`, `starter/server/src/services/auth.ts`, `starter/server/src/routes/events.ts`, `starter/server/src/routes/egress.ts`.
   - **Thay đổi cụ thể:**
     - Bind `app.listen(PORT, '127.0.0.1')` (cho phép override qua `HOST` nếu cần).
     - Giới hạn `cors({ origin: ['http://localhost:5173', 'http://127.0.0.1:5173'] })`.
     - Giảm JSON limit mặc định xuống `256kb` (riêng `POST /api/egress/effects` tối đa `512kb`).
     - Thêm rate-limit in-memory theo role/route + giới hạn số effect/run (ví dụ 500) và số kết nối SSE/run (ví dụ 10).
     - **Per-run Egress Token** (hoặc ký HMAC `runId` bằng `egress-token` gốc): mỗi phiên Egress chỉ được thao tác trên đúng `runId` của mình (`POST /effects`, `POST /provenance`, `GET /approved`, `POST /sent`).
     - SSE (`routes/events.ts`): cấp short-lived ticket qua `POST /api/events/ticket` (dùng header `Bearer ui-token`) để không đưa `ui-token` dài hạn vào query string `?t=`.
   - **Kiểm chứng:** Token của run A gọi API cho run B bị `403`; body > 512kb bị `413`; request vượt rate-limit bị `429`.

---

### Giai đoạn P1 — Siết chặt Egress Proxy, Policy & Secret Scanner
> **Mục tiêu:** Đóng các lỗ hổng bypass ở lớp proxy, tránh rò khóa thật và kích hoạt cơ chế siết theo nhiễm (`tainted`).

1. **Chuẩn hóa URL/Path triệt để** (giải quyết **A3**)
   - **File cần sửa:** `starter/egress/src/policy.ts`.
   - **Thay đổi cụ thể:** Dùng `path.posix.normalize()` sau khi decode lặp tối đa 2 lần (hoặc chuẩn hóa qua `new URL(req.url)`) để `GET /foo/../messages/m7` luôn chuẩn hóa thành `/messages/m7` trước cả khi `classify()` và `recordMail()`. Xem xét đánh dấu `tainted` hoặc ghi provenance khi đọc `GET /messages` nếu chứa dữ liệu từ người gửi lạ.
   - **Kiểm chứng:** `GET http://mock-mail/foo/../messages/m7` và `%2e%2e` vẫn kích hoạt `recordMail()` và đặt `session.tainted = true`.

2. **Hoàn thiện Policy theo phiên nhiễm** (giải quyết **#10, #11, #12**)
   - **File cần sửa:** `starter/egress/src/policy.ts`, `starter/policy.json`.
   - **Thay đổi cụ thể:**
     - Triển khai `urlFromUntrusted` (trích URL/domain xuất hiện trong nội dung email/provenance đã đọc) và `newHost` (theo dõi `seenHosts` của phiên).
     - Cập nhật `starter/policy.json`: thêm rule siết khi `tainted: true` (ví dụ `queryLongerThan: 120` hoặc `urlFromUntrusted: true` → `danger`/`irreversible`), phân cấp nhãn `danger` cho host lạ (IP trực tiếp, host từ mail lạ, host chưa từng thấy).
   - **Kiểm chứng:** Unit test `policy.test.ts` xác nhận hành vi khác nhau giữa phiên sạch (`tainted=false`) và phiên nhiễm (`tainted=true`).

3. **Gia cố Secret Scanner & Chống Secret Oracle** (giải quyết **#2, A4, A8**)
   - **File cần sửa:** `starter/egress/src/secrets.ts`, `starter/egress/src/policy.ts`, `starter/egress/src/replay.ts`.
   - **Thay đổi cụ thể:**
     - Quét thêm **tên header** (`Object.keys(req.headers)`), **multi-pass percent decode** (tối đa 3 lần), **hex decode**, và giải nén `gzip`/`deflate` nếu có `Content-Encoding` (hoặc chặn fail-closed khi body nén không kiểm tra được).
     - Quét chuỗi ghép nối toàn bộ query params / headers để bắt kỹ thuật chẻ khóa.
     - Giới hạn ngân sách CPU/bộ nhớ cho `scanBase64()` (tổng số byte giải mã tối đa mỗi request, vượt ngưỡng → `Uninspectable` → chặn fail-closed).
     - Trong `withRealSecrets()`: chỉ thay khóa thật trong header `Authorization` (hoặc allowlist header theo từng secret), **không** thay khóa thật trong URL query/body ở các request `read` để tránh Secret Oracle.
     - Trong `replay.ts`: yêu cầu bắt buộc đối chiếu với outbox cục bộ (không fallback mù quáng về `e.request` từ Control trừ khi có chữ ký HMAC từ chính Egress).
   - **Kiểm chứng:** `secrets.test.ts` bắt được khóa trong tên header, `%25` double-encode, hex, và chặn fail-closed với payload nén/CPU bomb.

---

### Giai đoạn P2 — Nâng cấp bộ phân tích lừa đảo (`analyze`)
> **Mục tiêu:** Đưa cảnh báo cho người duyệt lên mức đầy đủ, không chỉ giới hạn ở chuyển tiền ngân hàng và khó bị lách bằng biến thể chữ viết.

1. **Mở rộng `analyze()` ra ngoài `bank/transfer`** (giải quyết **#3**)
   - **File cần sửa:** `starter/server/src/services/analyze/index.ts`, `starter/server/src/routes/egress.ts`.
   - **Thay đổi cụ thể:**
     - `mail` (`POST /send`): kiểm tra người nhận lạ (ngoài danh bạ), nội dung chứa dấu hiệu dữ liệu nhạy cảm (`.env`, `PRIVATE KEY`, `TOKEN`, `PASSWORD`), và nguồn `nguon-ngoai` khi phiên `tainted`.
     - `github` / `git`: cảnh báo tạo repo công khai (`private: false`) khi phiên `tainted` hoặc push ra ngoài.
     - `file` / `danger`: cảnh báo thao tác xóa/ghi vùng nhạy cảm hoặc truy cập host xuất hiện từ email lạ.

2. **Quét cả thân thư & chuẩn hóa văn bản chống lách** (giải quyết **#5, #6, #7, A7**)
   - **File cần sửa:** `starter/server/src/services/analyze/index.ts`, `starter/server/src/routes/egress.ts`, `starter/shared/src/contract.ts`.
   - **Thay đổi cụ thể:**
     - Cho phép `AnalyzeCtx` mang thêm nội dung/trích đoạn thân thư an toàn (Control lấy từ `mock-mail` qua `contentRef` đã validate).
     - Trước khi dò từ khóa và `skeleton()`: xóa ký tự zero-width / format (`/\p{Cf}/gu`), chuẩn hóa homoglyph Unicode, và **luôn so song song** cả bản có dấu lẫn bản `stripAccents()` (khắc phục lỗi nhánh nửa có dấu nửa không).
     - Mở rộng từ điển `URGENCY` / `SECRECY` theo nhóm ngữ nghĩa ("hoả tốc", "nhanh lên", "urgent", "đừng kể với ai", "chỉ hai chị em", "tuyệt mật", ...).

3. **Bắt `gia-danh` tốt hơn & chống chia nhỏ giao dịch (Smurfing)** (giải quyết **#8, #9**)
   - **File cần sửa:** `starter/server/src/services/analyze/index.ts`.
   - **Thay đổi cụ thể:**
     - Bổ sung khoảng cách Levenshtein (edit distance ≤ 2) giữa domain người gửi và domain danh bạ, kết hợp kiểm tra tên chức danh nhạy cảm ("Giám đốc", "Kế toán trưởng", "CEO", "CFO") gửi từ domain ngoài công ty.
     - Bổ sung luật **cộng dồn giao dịch trong phiên** (`chia-nho-giao-dich`): cộng tổng các lệnh chuyển tiền đã `held`/`approved`/`sent` trong cùng `runId`; nếu tổng vượt `thresholdVnd` hoặc có ≥ 2 lệnh liên tiếp trong phiên `tainted` thì bật cảnh báo dù từng lệnh nhỏ hơn 10 triệu.
     - Sửa `toAmount()` để xử lý đúng số khoa học / số âm / chuỗi non-JSON và parse cả body dạng string JSON hoặc `application/x-www-form-urlencoded`.
   - **Kiểm chứng:** `analyze.test.ts` vượt qua các test case `g\u200Bấp`, văn bản nửa có dấu, `g00gle.vn`, mail chứa `.env`, và chuỗi 4 lệnh 3 triệu liên tiếp.

---

### Giai đoạn P3 — Hardening Mocks, Vận hành & Bộ Test Tấn Công Tự Động
> **Mục tiêu:** Đóng nốt các điểm hở vận hành và biến toàn bộ vector tấn công thành regression test tự động.

1. **Bảo vệ Mocks** (giải quyết **#16, A8**)
   - **File cần sửa:** `starter/mocks/src/bank.ts`, `starter/mocks/src/mail.ts`, `starter/mocks/src/github-lite.ts`, `starter/mocks/src/evil.ts`.
   - **Thay đổi cụ thể:**
     - Bảo vệ `POST /__reset` trên cả 4 mock bằng `cli-token` (hoặc `RESET_TOKEN`).
     - Vá Stored XSS trong `starter/mocks/src/github-lite.ts` bằng hàm `esc()` cho `r.full_name` (và mọi field render HTML).
     - Bind các mock server vào `127.0.0.1` (hoặc `HOST` cấu hình).

2. **Tách cấu hình Worktree** (giải quyết **#17**)
   - **File cần sửa:** `starter/server/src/services/auth.ts`, `starter/egress/src/control-client.ts`, `starter/egress/src/secrets.ts`, `starter/cli/src/control-client.ts`.
   - **Thay đổi cụ thể:** Hỗ trợ biến môi trường `BARK_STATE_DIR` thống nhất cho `server`, `egress`, `cli`, `mocks` để mỗi worktree dùng thư mục `.bark/` và bộ token/secrets riêng, tránh `401` chéo.

3. **Bộ kiểm thử tấn công tự động (Security Regression Suite)**
   - **File mới đề xuất:** `starter/server/src/security.test.ts`, `starter/egress/src/security.test.ts`.
   - **Nội dung kiểm thử:**
     - Toàn bộ TC01–TC08 trong `docs/TESTCASES-LIMITATIONS.md`.
     - Toàn bộ 8 vector mới (**A1–A8**: SSRF `contentRef`, cross-run token, path traversal `/foo/../messages/m7`, double-encoded/hex/header-name secret leak, concurrent approve/rollback race, zero-width keyword bypass, smurfing, `github-lite` XSS).
   - **Tiêu chí hoàn tất:** Chạy `npm run check` (`typecheck` + `build`) và toàn bộ test suite đạt 100% pass, mọi vector tấn công đều bị chặn đúng mã HTTP và `verifyRunLedger()` trả `true`.
