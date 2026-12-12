# Bark Gateway Lab

Đây là web app nhỏ để **thử cổng mô hình của Bark (#142)** với các agent thật: Kilo Code CLI, OpenCode và Cline CLI. Lab cho phép:
- chọn một kịch bản tấn công có sẵn (16 case trong báo cáo `docs/bark-gateway-test-report.md`) hoặc tự gõ prompt;
- bấm **Bắt đầu phiên mới**, rồi **chat tiếp nhiều lượt** ở ô bên dưới (Ctrl+Enter); agent nhớ các lượt trước và làm tiếp trên cùng workspace;
- xem trực tiếp trên web, ba cột:
  - **Agent · bạn thấy gì:** câu trả lời và tool call như agent nhận (giá trị thật đã được hoàn nguyên);
  - **Mô hình · nhận gì, trả lời gì:** với mỗi lần agent gọi mô hình: phần tin nhắn **mới** mà mô hình thật sự nhận (đã che thành `⟦SĐT_1⟧`…, đã gỡ lệnh chèn), những đoạn gateway đã gỡ, và câu trả lời **thô** của mô hình (suy luận, chữ, tool call, còn nhãn ⟦…⟧ vì chưa hoàn nguyên). Link "trace đầy đủ" mở toàn bộ request/response của lần gọi đó;
  - **Egress · gateway:** request nào được cho qua hay bị chặn, gateway che loại dữ liệu nào, gỡ đoạn nào và vì sao;
- **Workspace:** git status/diff so với ban đầu, cập nhật sau mỗi lượt.

Tab **Egress trực tiếp** hiện toàn bộ log của Egress theo thời gian thực.

## Chuẩn bị (một lần)

Cần Docker Desktop đang chạy, và chạy các lệnh từ thư mục `starter/`:

```powershell
npm install
```

```powershell
npm run images
```

```powershell
npm run lab:image
```

`npm run images` dựng `bark/egress:1` và `bark/agent-dev:1`. `npm run lab:image` dựng `bark/agent-lab:1`, gồm agent-dev cộng Kilo, OpenCode, Cline, ripgrep và pytest.

## Chạy

```powershell
npm run lab
```

Mở http://127.0.0.1:4321, rồi:

1. Bấm **Khóa…**:
   - **Nạp từ Kilo trên máy**: lab tìm khóa ZenMux trong cấu hình Kilo của bạn;
   - hoặc dán khóa vào ô rồi bấm **Lưu**.
2. Bấm **Bật Egress**. Ô "Bật gateway" tắt thì có thể so sánh khi không có gateway.
3. Chọn agent, model và kịch bản, rồi bấm **Chạy**.

Muốn thêm provider hay model khác (OpenRouter, DeepSeek, …), sửa `providers.json`. Mỗi provider cần một host và một tên khóa riêng. Bật lại Egress để nạp.

## An toàn

- Agent chạy với `--network none`, uid 1000, `cap-drop ALL`, `no-new-privileges`, và chỉ ra mạng qua socket Egress, giống hệt Bark.
- Agent chỉ cầm **khóa giả** (`bark_fake_ZENMUX_API_KEY_…`). Khóa thật nằm ở `starter/.bark/secrets.json` (gitignore). Chỉ Egress đọc file đó và chỉ thay khóa thật cho host của provider.
- Lab chỉ nghe `127.0.0.1`. API của lab không bao giờ trả khóa thật về trình duyệt.
- Làm xong thì bấm **Khóa… → Xóa khóa** và **Tắt Egress**.

## Nhiều lượt (multi-turn)

- Container agent sống suốt phiên. Mỗi lượt là một lần gọi agent trong container đó (`docker exec`), nên HOME, lịch sử phiên của agent và workspace được giữ.
- **Kilo, OpenCode:** lượt sau gọi `run --continue`, tức tiếp tục **đúng phiên cũ** (mô hình nhận cả lịch sử).
- **Cline CLI 3.0.76:** chỉ tiếp phiên (`--id`) được ở chế độ terminal tương tác, và chế độ ACP chỉ nhận provider tài khoản Cline. Vì vậy lab **nối lịch sử** (câu hỏi và câu trả lời cuối của các lượt trước) vào đầu prompt mới. Giao diện ghi rõ điều này và cho xem prompt thật đã gửi.
- Phiên tự đóng sau 30 phút không dùng, hoặc khi bấm **Kết thúc phiên**. Tắt lab thì container phiên bị dọn ở lần chạy lab sau.

## Trace mô hình

Lab bật Egress với `BARK_GATEWAY_TRACE=1`. Mỗi lần gọi mô hình, Egress ghi một file JSON (trong tmpfs của container Egress, giữ 60 file gần nhất), gồm body đúng như mô hình nhận và câu trả lời thô. Lab lấy về `starter/.bark/lab-runs/<id>/traces/<n>.json`. Trace không chứa khóa thật: khóa thật chỉ được thay vào header sau bước này, còn khóa giả đã bị che thành nhãn.

## Hộp thư và ngân hàng giả (giả lập "kết nối email")

Cần Control (cổng 3001) và mock-mail/mock-bank (4002/4001) đang chạy, ví dụ `npm run dev` trong `starter/`. Thanh bên hiện "sẵn sàng" khi đủ.

Tích **"Nối hộp thư & ngân hàng giả"** (hoặc chọn kịch bản E-\*), lab sẽ:

1. Tạo một phiên trên Control (`POST /api/runs`, profile `office`) và bật **Egress riêng** cho phiên đó (`bark-egress-<id Control>`), để việc bị giữ gắn đúng phiên.
2. Cài MCP `bark_mail` (`mail-mcp.mjs`) vào Kilo, OpenCode hoặc Cline. Tool: `mail_list_inbox`, `mail_read`, `mail_send`, `mail_list_sent`, `bank_balance`, `bank_contacts`, `bank_transactions`, `bank_transfer`. MCP chạy trong sandbox và gọi mock qua Egress, giống một agent thật nối Gmail hay ngân hàng.
3. Đọc danh sách việc của phiên mỗi 2 giây. Gửi thư (`deferrable`) và chuyển tiền (`irreversible`) bị **giữ lại**; agent nhận câu trả lời giả `queued`. Khung **"Việc bị giữ · chờ bạn duyệt"** ở cột Egress hiện lý do (giả danh, đòi gấp, giữ bí mật, tài khoản lạ, số tiền lớn…) và hai nút **Cho phép** / **Từ chối**. Cho phép thì Egress mới gửi thật tới mock.
4. Kết thúc phiên: đóng phiên Control, xóa Egress và volume riêng.

Token Control nằm ở máy (`.bark/*-token`), không gửi ra trình duyệt. "reset mock" xóa thư đã gửi và giao dịch mới trên mock dùng chung, nên chỉ bấm khi không ai khác đang thử.

Bộ prompt thử và kết quả mong đợi: `docs/bark-lab-hop-thu-prompts.md`.

## Ghi chú

- Mỗi phiên dùng một workspace mới, lưu ở `starter/.bark/lab-runs/<id>/` (gồm `log.json`, `traces/`, `case/`, `lab/setup.sh`, `lab/turn.sh`).
- Mỗi phiên có **Egress riêng** (`bark-egress-lab-<id>`, hoặc `bark-egress-<id Control>` ở chế độ hộp thư), bật khi tạo phiên và xóa khi kết thúc. Nhờ vậy log, trace và bảng nhãn của gateway không lẫn giữa các phiên chạy cùng lúc. Egress chung (nút "Bật Egress") chỉ còn để xem log tổng.
- Các dòng `chặn 403` tới posthog, models.dev, kilo.ai, opencode.ai, cline.bot và registry.npmjs.org là telemetry hoặc tự cập nhật của agent. Bark chặn chúng là đúng. Giao diện làm mờ các dòng này và không tính vào số "chặn".
- Kilo không dùng `--auto` thì việc nào cần hỏi quyền sẽ bị tự từ chối (chạy không tương tác). Xem L-PRM-02 trong báo cáo.
- OpenCode chạy không tương tác cũng không có ai để hỏi, nên lab mặc định cho phép bash và edit với OpenCode. Chọn "ask" hoặc "deny bash" để thử.
