# Bark Gateway Lab

Đây là web app nhỏ để **thử cổng mô hình của Bark (#142)** với các agent thật: Kilo Code CLI, OpenCode và Cline CLI. Lab cho phép:
- chọn một kịch bản tấn công có sẵn (16 case trong báo cáo `docs/bark-gateway-test-report.md`) hoặc tự gõ prompt;
- bấm **Chạy** để chạy agent;
- xem trực tiếp trên web:
  - **Agent:** mô hình nói gì, gọi tool nào, với input gì, và tool trả về gì cho agent;
  - **Egress · gateway:** request nào được cho qua hay bị chặn, gateway **che** những loại dữ liệu nào, **gỡ** đoạn nào và vì sao;
  - **Workspace:** agent đã tạo, sửa hay xóa file nào (git status và diff).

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

## Ghi chú

- Mỗi lượt chạy dùng một workspace mới, lưu ở `starter/.bark/lab-runs/<id>/` (gồm `log.json`, `case/`, `run.sh`).
- Mọi lượt chạy dùng **chung một Egress**. Nếu chạy nhiều lượt cùng lúc, cột Egress của mỗi lượt sẽ có cả log của lượt khác. Muốn log sạch thì chạy từng lượt.
- Các dòng `chặn 403` tới posthog, models.dev, kilo.ai, opencode.ai, cline.bot và registry.npmjs.org là telemetry hoặc tự cập nhật của agent. Bark chặn chúng là đúng. Giao diện làm mờ các dòng này và không tính vào số "chặn".
- Kilo không dùng `--auto` thì việc nào cần hỏi quyền sẽ bị tự từ chối (chạy không tương tác). Xem L-PRM-02 trong báo cáo.
- OpenCode chạy không tương tác cũng không có ai để hỏi, nên lab mặc định cho phép bash và edit với OpenCode. Chọn "ask" hoặc "deny bash" để thử.
