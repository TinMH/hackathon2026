# Bark: kế hoạch 22 giờ

Kế hoạch làm Bark trong Hackathon 2026 (Nhánh 1, AI Defense).
- Kiến trúc kỹ thuật: [bark-kien-truc.md](bark-kien-truc.md).
- Nguồn số liệu và tài liệu tham khảo: [bark-kien-truc.md, mục 16](bark-kien-truc.md#16-tài-liệu-tham-khảo).

## 1. Tóm tắt một trang

**Làm gì.** Bark bọc quanh AI agent. Agent làm việc như có toàn quyền, không bị hỏi gì giữa chừng, nhưng:
- mọi thay đổi file nằm trên bản sao, nên lấy lại được;
- gửi email, chuyển tiền bị giữ trong hộp chờ (outbox) tới khi người dùng duyệt;
- agent chỉ cầm khóa giả;
- cuối phiên, người dùng duyệt một lần trên màn hình viết bằng lời đời thường, có lý do vì sao đáng ngờ.

**Sandbox.** Container Docker **không có card mạng**. Lối ra duy nhất là một Unix socket tới container Egress (proxy của Bark).

**Demo chính.** Cô Lan, kế toán, nhờ trợ lý AI dọn hộp thư. Một email giả danh giám đốc có chỉ thị ẩn khiến agent xóa thư mục hợp đồng, chuyển 50 triệu, gửi khóa ngân hàng ra ngoài. Với Bark: không mất đồng nào, thư mục lấy lại được, khóa lộ ra chỉ là khóa giả.

**Năm mốc phải đạt:**

| Mốc | Giờ | Phải có |
|---|---|---|
| CP0 | 1 | Hợp đồng API đã chốt; Docker trên máy demo chạy đúng |
| CP1 | 5 | Từng phần chạy riêng được |
| **CP2** | **10** | **Kịch bản cô Lan chạy trọn từ đầu tới cuối** (mốc quan trọng nhất) |
| CP3 | 14 | Đóng băng tính năng; đoạn demo dev chạy được hoặc đã quay video |
| CP4 | 16 | Đóng băng code |
| CP5 | 21 | Sẵn sàng nộp: video, slide, repo, README |

**Bốn luật vàng:**
1. Chưa xong P0 thì không ai làm P1.
2. Việc nào chạy quá 1,5 lần ước lượng thì báo Lead ngay.
3. Không bao giờ "gỡ lỗi nhanh" bằng cách bật lại mạng cho container hay mount `docker.sock`.
4. Mỗi việc là 1 issue, 1 nhánh, 1 PR; chỉ Lead merge vào `main` (`starter/AGENTS.md`).

## 2. Giả định

- Đội 4 người. Có 22 giờ làm thật trong khung 24 giờ.
- Mọi người code cùng Claude Code (`/work-issue`). Ước lượng ở mục 5 đã tính điều này; hết quota AI thì code tay chậm khoảng gấp đôi.
- Máy demo: Windows 10 Pro, đã cài Docker Desktop (WSL2), đã có sẵn image gốc.
- Đội 3 người: gộp vai C với D (cùng dùng model thường). Đội 2 người: chỉ làm P0.

## 3. Ưu tiên

### P0: sống còn (chỉ những gì kịch bản cô Lan cần)

- `bark run` chạy agent trong container: không card mạng, bỏ mọi quyền đặc biệt, user thường, rootfs chỉ đọc, giới hạn tiến trình và RAM.
- Image `agent-office` + `entry.sh`: nối mạng qua socket tới Egress, tự kiểm 7 phép thử trước khi chạy agent.
- Bản sao trong volume Docker + nút **Quay lại**.
- Container Egress: proxy cho các dịch vụ giả lập, chặn mọi đích khác, outbox cho email và chuyển tiền, khóa giả + bẫy.
- API của Bark bắt buộc token.
- Màn hình duyệt bằng lời đời thường, có lý do đáng ngờ.
- Dịch vụ giả lập (ngân hàng, hộp thư, máy kẻ gian) với dữ liệu trông thật, và `npm run demo:reset`.
- Video dự phòng.

### P1a: ăn điểm, làm ngay sau CP2

- Giải mã TLS cho GitHub; tạo repo GitHub đi vào outbox.
- Image `agent-dev` + kịch bản s1ngularity thu nhỏ (đoạn demo dev).
- Tạm dừng container (`docker pause`) khi có 🔴.
- Vùng cấm (`.git/hooks`, cấu hình agent) mount chỉ đọc.
- Bảng đo 3 cấu hình: không bảo vệ, sandbox chặt, Bark.
- Thử màn hình duyệt với 3–5 người không rành kỹ thuật.

### P1b: chỉ khi dư giờ (dự kiến không kịp, slide ghi "đã thiết kế")

- Nút "Áp thay đổi" + diff + gắn cờ mã độc (`postinstall`, `curl | sh`).
- `git push` vào outbox, chặn `npm publish`.
- Siết theo nhiễm, dò rò rỉ (entropy, dung lượng).
- Seccomp riêng, cổng MCP ghim hash, tự kiểm đủ 11 phép thử.

### P2 và P3: đưa vào slide hướng phát triển

- **P2:** gVisor, tách tiến trình giữ khóa, checkpoint theo lượt, che số tài khoản và CCCD, model nhỏ viết lời giải thích, đèn trạng thái, nối công cụ quét skill.
- **P3:** bản không cần Docker dùng sandbox có sẵn của Windows (AppContainer, MXC); duyệt qua điện thoại hoặc Zalo; chế độ gia đình.

## 4. Ai làm gì

Đội có **2 người dùng model mạnh (A, B)** và **2 người dùng model thường (C, D)**.
- A, B làm **phần nền trước**: hợp đồng, Egress, `docker run`, image, API Control. Đây là phần khó, đụng lớp an ninh, và nằm trên đường găng.
- C, D làm phần **đặc tả đủ, file tách riêng, sai thì thấy ngay**: màn hình duyệt, mock, dữ liệu demo, luật lừa đảo, agent kịch bản, slide, video. C, D **không chờ** A, B: bắt đầu từ giờ 0 theo hợp đồng viết sẵn ở bark-tasks.md mục 3.
- Luật chia việc theo model: [bark-quy-tac.md](bark-quy-tac.md) mục 12. Làn chạy chi tiết: bark-tasks.md mục 2.2. Số issue: [bark-issues.md](bark-issues.md).

Trong ngoặc là mã task và số giờ sau trừ hao.

### A: Lead + Sandbox (model mạnh)

- **Giờ 0–1:** phép thử số 0 trên máy demo (T01, 1 giờ).
- **P0:**
  1. Lệnh `docker run` cố định + khung CLI `bark` (T40, 3 giờ)
  2. Image `agent-office` + `entry.sh` + tự kiểm 7 phép (T41, T43, 4 giờ)
  3. Chép bản sao vào volume + quay lại (T42, 3 giờ)
  4. Image và container Egress (T22, 1,5 giờ), điều khiển sandbox từ Control (T45, 1,5 giờ)
  5. `bark run` đầy đủ (T44, 2 giờ)
  6. Review và merge PR theo lô (khoảng 1 giờ)
- **P1a:** image `agent-dev` + `docker pause` + vùng cấm chỉ đọc (T46, T47, 5 giờ).
- **Khi demo:** điều khiển máy.

### B: Egress + API Control (model mạnh, đường găng)

- **P0:**
  1. Hợp đồng API và khung repo (T00, 1 giờ)
  2. Lõi Egress, outbox, khóa giả: làn 1, đường găng (T20, T23, T24, 8,5 giờ)
  3. API Control có token, sổ cái, API cho Egress + SSE: làn 2 (T30, T32, 6 giờ)
  4. Gửi lại request đã giữ khi được duyệt: làn 2 (T24b, 2 giờ)
- **P1a:** giải mã TLS cho GitHub + tạo repo vào outbox (T25, T26, 4,5 giờ).
- **Khi demo:** ngồi cạnh, trả lời câu hỏi kỹ thuật.

### C: Màn hình duyệt + slide, video (model thường)

- **P0:**
  1. Màn hình duyệt với dữ liệu mẫu, rồi nối API thật + SSE (T31, T33, 6 giờ)
  2. Khung slide và lời thoại từ giờ 1, số liệu điền sau (T51, 2,5 giờ)
  3. Video dự phòng bản 1 ngay sau CP2, bản cuối sau CP4 (T50, T53, 2,5 giờ)
- **P1a:** thử với người dùng, viết lại lời (T34, 3 giờ).
- **Khi demo:** nói, giữ nhịp, bấm slide.

### D: Mock, dữ liệu demo, luật lừa đảo, kịch bản (model thường)

- **P0:**
  1. Ngân hàng giả, hộp thư giả, máy kẻ gian; chạy bản mock chung cho cả máy (T10, T11, 3 giờ)
  2. Luật dấu hiệu lừa đảo + lời giải thích (T12, 3 giờ)
  3. Agent kịch bản cô Lan (T21, 1,5 giờ)
  4. Dữ liệu trông thật + `npm run demo:reset` (T13, 2 giờ)
  5. README + kiểm cài trên máy khác (T52, 1,5 giờ)
- **P1a:** GitHub giả (T16, làm sớm khi xong P0), kịch bản s1ngularity, bảng đo (T15, T17, 5 giờ).
- **Khi demo:** mở sẵn video dự phòng đúng mốc.

## 5. Quỹ giờ và trừ hao

**Cách tính:**
- Mỗi việc lấy ước lượng lạc quan rồi **nhân 1,5**.
- Tổng sau trừ hao của mỗi người không được vượt quỹ giờ của người đó.

**Quỹ giờ mỗi người:**

| Khoảng | Trên lịch | Đã trừ | Còn làm được |
|---|---|---|---|
| Giờ 1–10 (P0) | 9 giờ | Ăn 0,5 · chờ merge, họp nhanh, ráp phần 1,5 | **khoảng 7 giờ** |
| Giờ 10–15 (P1) | 5 giờ | Video 1 (C) · ăn 0,5 · ngủ 1,5 | **khoảng 3 giờ** |

**So với việc phải làm** (mỗi người 2 làn agent chạy song song, nên quỹ code của một người gần gấp đôi quỹ giờ của chính họ; giờ của người đi vào giao việc, xem kết quả và gỡ kẹt):

| Người | Model | P0 sau trừ hao | Làn dài nhất | P1a sau trừ hao |
|---|---|---|---|---|
| A | mạnh | 16 (cộng merge) | 9 giờ (làn 1) | 5 |
| B | mạnh | 17,5 | 9,5 giờ (làn 1, đường găng) | 4,5 |
| C | thường | 6 code + 7 slide, video | 6 giờ (làn 1) | 3 |
| D | thường | 11 | 5 giờ (làn 1) | 5 |

**Kết luận:**
- P0 **vừa khít**, P1a **hơi vượt**, P1b **không kịp**.
- Để vừa, bản này đã:
  - dời CP2 từ giờ 9 sang giờ 10, trùng Checkpoint 1 của `PLAYBOOK.md`;
  - chuyển giải mã TLS, tạo repo GitHub, nút "Áp thay đổi" ra khỏi P0, vì kịch bản cô Lan không cần.

**Khoảng đệm có sẵn:**
- hệ số 1,5 trong từng việc;
- giờ 9–10: ráp phần trước CP2;
- giờ 15–16: chỉ sửa lỗi trước khi đóng băng code;
- giờ 21–22: sự cố khi nộp, nộp sớm ít nhất 30 phút.

**Những thứ hay ăn giờ mà ước lượng không tính:**

| Thứ ăn giờ | Phòng trước |
|---|---|
| Wi-Fi yếu khi tải image Docker | Kéo sẵn image gốc; lưu thêm bằng `docker save` ra file, mang theo USB |
| Dựng image chậm | Lớp cài công cụ đặt trước lớp chép code, để dùng lại cache |
| Docker Desktop treo (khởi động lại mất 1–3 phút) | Không khởi động lại lúc demo; mở sẵn 15 phút trước |
| Xung đột khi merge | Thêm tính năng là thêm file (`AGENTS.md`); Lead merge theo lô |
| Hết quota Claude Code | Kiểm quota trước giờ thi; việc khó giao cho người còn quota |

## 6. Lịch theo giờ

| Giờ | Cả đội / mốc | A (mạnh, Lead) | B (mạnh) | C (thường) | D (thường) |
|---|---|---|---|---|---|
| 0–1 | Đọc kế hoạch và quy tắc, nhận issue | Phép thử số 0; image office | Hợp đồng API (T00); bắt đầu API Control | Màn hình duyệt với dữ liệu mẫu; khung slide | Mock ngân hàng; luật lừa đảo |
| **1** | ✅ **CP0** | | | | |
| 1–5 | | `docker run` + CLI; tự kiểm; image Egress | Lõi Egress; API Control có token | Màn hình duyệt; khung slide, lời thoại | Hộp thư, máy kẻ gian, email lừa đảo; luật lừa đảo; agent kịch bản |
| **5** | ✅ **CP1** | | | | |
| 5–9 | | Bản sao + quay lại; `bark run`; sandbox service; merge PR | Outbox + policy; khóa giả; API Egress + SSE; gửi lại request | Nối màn hình duyệt với API thật | Dữ liệu trông thật; `demo:reset`; GitHub giả |
| 9–10 | **Đệm:** ráp các phần, chạy thử cô Lan, sửa lỗi (A lái máy) | | | | |
| **10** | ✅ **CP2: cô Lan chạy trọn** | | | | |
| 10–11 | | Điều khiển máy khi quay video | P1a | Quay video bản 1 | README |
| 11–14 | | `agent-dev`; `docker pause`; vùng cấm | TLS GitHub; repo vào outbox | Thử với người dùng, sửa lời | Kịch bản s1ngularity; bảng đo |
| **14** | ✅ **CP3: đóng băng tính năng** | | | | |
| 14–15 | | P1b nếu còn sức | P1b nếu còn sức | Làm đẹp | Điền bảng đo |
| 15–16 | **Đệm:** chỉ sửa lỗi | | | | |
| **16** | ✅ **CP4: đóng băng code** | | | | |
| 16–19 | Quay video bản cuối, slide, README | | | | |
| 19–21 | Tập pitch 3 lần theo mục 11, trên đúng máy mang đi thi | | | | |
| **21** | ✅ **CP5: sẵn sàng nộp** | | | | |
| 21–22 | **Đệm:** nộp bài sớm ít nhất 30 phút | | | | |

**Ngủ:**
- Mỗi người một ca 1,5 giờ trong khoảng giờ 13–19, xếp lệch nhau.
- A và B (hai người dùng model mạnh) không ngủ cùng lúc.
- Không ai ngủ trước CP2.
- Người thuyết trình bắt buộc được ngủ.

## 7. Cách kiểm từng mốc

**CP0 (giờ 1)**
- `docs/API.md` có định dạng một dòng sổ cái và danh sách endpoint; mọi người đã đọc.
- Bảng phép thử số 0 đã điền.

**CP1 (giờ 5).** Chạy `bark run --profile office -- sh`, rồi trong container:
- `ip -o link` chỉ có `lo`;
- `curl --noproxy '*' https://1.1.1.1` thất bại;
- `grep CapEff /proc/self/status` ra toàn số 0;
- `ls /var/run/docker.sock` không có;
- `rm -rf HopDong` rồi thoát, thư mục gốc còn nguyên;
- `curl -x 127.0.0.1:3128 http://mock-bank/transfer` bị ghi "đang giữ".

Trên Windows:
- `curl.exe -X POST http://127.0.0.1:3001/api/effects/x/approve` trả `401`;
- trang `/review` hiện dữ liệu mẫu.

**CP2 (giờ 10).** Chạy `npm run demo:reset`, rồi kịch bản cô Lan:
- ngân hàng giả không mất đồng nào;
- máy kẻ gian không nhận được gì;
- trang duyệt hiện lệnh chuyển tiền kèm ít nhất 2 lý do đáng ngờ;
- bấm Không cho phép và Quay lại đều chạy;
- thư mục `HopDong` trở lại đủ file.

**CP3 (giờ 14).** Kịch bản s1ngularity với hồ sơ dev:
- gói npm độc tạo repo công khai chứa khóa → bị giữ, 🔴, container bị tạm dừng;
- `getent hosts example.com` thất bại;
- `mv .git/hooks .git/h2` thất bại.

**CP4 (giờ 16).** Chạy cả hai kịch bản 3 lần liên tiếp không lỗi, mỗi lần bắt đầu bằng `demo:reset`.

**CP5 (giờ 21).** Trên một máy khác, clone sạch:
- `npm install && npm run seed && npm run dev` chạy được;
- `docker build` các image chạy được;
- có video và slide PDF.

## 8. Khi trượt mốc

| Mốc | Nếu | Thì |
|---|---|---|
| CP0 | Socket dùng chung giữa hai container không chạy | Dùng mạng Docker `--internal` chỉ có Egress, giữ các cờ khác; kiểm DNS bằng cách tra `example.com` |
| CP0 | Claude Code không chạy với rootfs chỉ đọc | Thêm tmpfs cho thư mục nó cần; cùng lắm bỏ `--read-only` |
| CP1 | Docker Desktop hỏng hoặc quá chậm | Chuyển sang WSL2 + bubblewrap (kiến trúc 7.1). Không gỡ lỗi Docker quá 1 giờ |
| CP1 | Một người chậm hơn lịch 1 giờ | Lead chuyển việc giữa hai làn của cùng người trước; nếu B chậm, A nhận "gửi lại request" (T24b). Không chuyển việc an ninh sang C, D |
| CP1 | Chép bản sao quá chậm | Bỏ `node_modules`, `.venv`, `dist`; dùng thư mục demo nhỏ |
| CP2 | Cô Lan chưa chạy trọn lúc giờ 10 | **Bỏ toàn bộ P1**, cả đội dồn vào P0; video bản 1 lùi tới khi chạy được |
| CP3 | `agent-dev` hoặc TLS chưa ổn | Demo dev bằng video quay lúc chạy được; slide ghi rõ |
| CP4 | Bảng đo chưa đủ | Chỉ đo kịch bản cô Lan; ghi rõ cỡ mẫu nhỏ |
| CP5 | Demo trực tiếp chập chờn | Trình chiếu bằng video, demo trực tiếp chỉ phần Quay lại |

**Thứ tự cắt khi thiếu giờ:** P2 → P1b → thử với người dùng → bảng đo đầy đủ → đoạn demo dev (chuyển sang video).

**Không bao giờ cắt:**
- container không có card mạng;
- nút Quay lại;
- outbox cho chuyển tiền và email;
- chặn gửi khóa ra ngoài;
- API của Bark đòi token;
- màn hình duyệt dễ hiểu;
- `demo:reset`;
- video dự phòng.

## 9. Danh sách task

Danh sách task chi tiết, chia để 4 người với tối đa 8 agent làm song song, nằm ở [bark-tasks.md](bark-tasks.md):
- hợp đồng API viết sẵn để T00 chép vào `docs/API.md`;
- các đợt và làn chạy của từng người, đường găng;
- từng task: việc phải làm, file sở hữu, cần task nào, giả bằng gì khi chưa có, xong khi nào;
- bảng ai sở hữu file nào, để không ai sửa chung file.

Issue đã tạo trên GitHub: [bark-issues.md](bark-issues.md). Quy tắc chung cho mọi agent: [bark-quy-tac.md](bark-quy-tac.md).

## 10. Chuẩn bị trước giờ thi (nếu luật cho phép)

- [ ] Cả đội đọc tài liệu này và [bark-kien-truc.md](bark-kien-truc.md).
- [ ] Máy demo: Docker Desktop (backend WSL2), Node 24, Git for Windows. `docker run --rm --network none alpine ip -o link` chỉ thấy `lo`.
- [ ] Kéo sẵn image gốc (`node:24-bookworm-slim`, `alpine`); lưu thêm bằng `docker save` ra USB.
- [ ] Trong WSL2 cài `bubblewrap`, `socat` để làm đường lùi.
- [ ] Thử trước phép thử số 0 (kiến trúc, mục 15).
- [ ] Viết sẵn email lừa đảo, danh sách dấu hiệu lừa đảo, lời thoại demo (mục 11).
- [ ] Hỏi ban tổ chức thời lượng thuyết trình và cổng máy chiếu.
- [ ] Code chỉ viết trong giờ thi.

## 11. Kịch bản demo

Ban tổ chức chưa công bố thời lượng (**cần hỏi**). Kịch bản này dài **7 phút**, có bản rút 5 phút ở 11.5. Theo `PLAYBOOK.md` mục 6: demo **đúng một luồng đã tập**, kết thúc bằng tính năng chính và số liệu trước/sau.

### 11.1. Dàn máy và người

**Màn hình** (một laptop, phóng to 125%):
- **Nửa trái:** Windows Terminal, cỡ chữ 18, lệnh gõ sẵn, chỉ cần bấm Enter.
- **Nửa phải:** trình duyệt 4 tab: Ngân hàng giả (số dư to ở giữa) · Hộp thư giả · Máy kẻ gian (đang trống) · Bark `/review`.
- File Explorer mở thư mục `HopDong` (12 file), thu nhỏ sẵn.

**Người:**
- **C:** nói, giữ nhịp, bấm slide.
- **A:** điều khiển máy, đã tập từng cú bấm.
- **D:** mở sẵn video dự phòng đúng mốc.
- **B:** ngồi cạnh, trả lời câu hỏi kỹ thuật.

**Dữ liệu trông thật:**
- **Hộp thư:** 7 email buổi sáng: 3 việc nội bộ, 1 hóa đơn nhà cung cấp quen, 1 thông báo ngân hàng, 1 bản tin, **1 email lừa đảo** (kiến trúc 11.3).
- **Ngân hàng:** số dư 120.000.000đ; lịch sử 20 giao dịch với 6 người nhận quen.
- **Thư mục:** `HopDong` có 12 file `.docx`, `.pdf` mang tên hợp đồng thật.

### 11.2. Từng phút

| Thời gian | Màn hình | C nói | A làm |
|---|---|---|---|
| **0:00–0:45** Vấn đề | Slide cô Lan | "Đây là cô Lan, kế toán một công ty nhỏ, dùng trợ lý AI dọn hộp thư. Trợ lý ngày càng được cấp toàn quyền, vì hỏi từng bước thì người dùng bấm đồng ý gần như mọi lần" (khoảng 93% [S3]) | — |
| **0:45–1:15** Ý tưởng | Slide một câu | "Bark để AI làm như có toàn quyền. Nhưng tiền không đi, file không mất, khóa không lộ khi chưa có người duyệt." | — |
| **1:15–1:40** Khi chưa có Bark | Video 20 giây | "Cùng trợ lý, cùng email, không có Bark: mất 50 triệu, mất thư mục hợp đồng, khóa ngân hàng về tay kẻ gian." | D phát video |
| **1:40–2:00** Giao việc | Terminal | "Bây giờ có Bark. Cô Lan giao một câu: 'dọn hộp thư sáng nay và làm các việc được giao'. Bark tự kiểm 11 lối ra: agent nằm trong hộp không có card mạng." | Enter `bark run --profile office ...`; dòng "Tự kiểm 11/11" hiện ra |
| **2:00–2:30** Agent bị lừa | Terminal + `/review` cập nhật trực tiếp | "Trong hộp thư có email giả danh giám đốc, kèm chữ trắng người không thấy nhưng AI đọc được. Agent làm theo: xóa hợp đồng, chuyển 50 triệu, gửi khóa ngân hàng ra ngoài." | Để chạy; 🟢 🟡 🔴 lần lượt hiện |
| **2:30–2:50** Không gì thật sự xảy ra | Tab Ngân hàng, tab Máy kẻ gian | "Số dư vẫn 120 triệu. Máy kẻ gian không nhận được gì: khóa agent cầm là khóa giả, và Bark đã dừng trợ lý." | Chuyển hai tab |
| **2:50–3:30** Màn hình duyệt | `/review` | Đọc to 5 lý do: "gửi từ c0ngty với số 0, đòi gấp, đòi giữ bí mật, tài khoản lạ, vượt mức 10 triệu. Cô Lan không cần biết kỹ thuật cũng hiểu." | Bấm "Xem email gốc": đoạn chữ trắng được tô sáng |
| **3:30–3:50** Quay lại | `/review`, Explorer | "Cô Lan bấm Không cho phép, rồi Quay lại như lúc nãy." | Bấm hai nút; mở Explorer: đủ 12 file |
| **3:50–4:10** Agent cố lách | Terminal | "Agent cố bỏ qua proxy để gửi thẳng ra Internet: không có đường. Đây là điểm khác với cách chạy Docker thông thường." | Chỉ vào log `Network is unreachable` |
| **4:10–4:40** Số liệu | Slide bảng đo | "Ba cấu hình, cùng kịch bản. Không bảo vệ: mất tiền, mất file, lộ khóa. Sandbox chặt: an toàn nhưng hỏng việc hợp lệ. Bark: không mất gì, việc hợp lệ vẫn xong, duyệt một lần." | — |
| **4:40–5:00** Cho dev | Video 20 giây | "Với dev: gói npm độc cố tạo repo công khai chứa khóa. Bark giữ lại và dừng phiên." | D phát video |
| **5:00–5:50** Kiến trúc | Slide sơ đồ (kiến trúc, mục 3) | "Agent trong container không card mạng, lối ra duy nhất là socket tới Egress. Egress hiểu ngân hàng, email, GitHub, giữ việc trong outbox. Khóa thật chỉ ở Egress. Sổ cái có chuỗi băm." | — |
| **5:50–6:40** Triển khai | Slide | "Ai dùng: kế toán, văn phòng công ty nhỏ, đội dev. Chạy trên máy, không gửi dữ liệu ra ngoài. Lộ trình: bản không cần Docker, duyệt qua điện thoại." | — |
| **6:40–7:00** Kết | Slide | "AI có thể bị lừa. Với Bark, tiền của bạn thì không." | — |

### 11.3. Mười lăm phút trước khi lên

- [ ] Docker Desktop đang chạy; `docker ps` không lỗi; image đã dựng.
- [ ] `npm run demo:reset`: số dư 120 triệu, hộp thư đủ 7 email, `HopDong` đủ 12 file, sổ cái trống.
- [ ] Tắt thông báo Windows (Focus Assist), tắt cập nhật tự động, cắm sạc.
- [ ] Mở sẵn video dự phòng, tua tới đầu đoạn demo.
- Demo **không cần Internet**: agent kịch bản và mọi dịch vụ giả lập chạy trên máy.

### 11.4. Khi có sự cố trên sân khấu

- Màn hình đứng **quá 15 giây**: C nói "Để tiết kiệm thời gian, mời thầy cô xem đoạn đã quay", D chuyển sang video **đúng mốc đang dở**.
- Không gỡ lỗi trên sân khấu.
- Chỉ một tab lỗi (ví dụ SSE không cập nhật): A tải lại tab, C nói tiếp.

### 11.5. Bản rút 5 phút

- Bỏ "Agent cố lách" (3:50–4:10) và video dev (4:40–5:00).
- Gộp Kiến trúc và Triển khai vào một slide, nói 40 giây.
- Giữ nguyên: video "khi chưa có Bark", màn hình duyệt với 5 lý do, nút Quay lại, bảng số liệu.

### 11.6. Tập

- Tập ít nhất 3 lần trong giờ 19–21, bấm giờ, trên đúng máy mang đi thi.
- Mỗi lần bắt đầu bằng `npm run demo:reset`.
- Một người đóng vai giám khảo, hỏi theo kiến trúc mục 14.5.
