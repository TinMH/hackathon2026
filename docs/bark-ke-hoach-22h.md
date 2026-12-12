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
| CP3 | 14 | Đóng băng tính năng; đoạn demo dev chạy được hoặc đã quyết định bỏ khỏi demo trực tiếp |
| CP4 | 16 | Đóng băng code |
| CP5 | 21 | Sẵn sàng nộp: slide, repo, README |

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
- Slide ảnh chụp từng bước của kịch bản cô Lan (dự phòng khi demo lỗi). Không quay video.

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

- **A, B dùng model mạnh nhưng ít quota:** chỉ làm **core nặng**, tức việc trên đường găng và việc mà sai một chỗ là lọt ra ngoài không ai thấy. Thời gian còn lại dùng để duyệt PR nhãn `review:manh` của C, D.
- **C, D dùng model thường nhưng nhiều quota:** nhận mọi việc còn lại, mỗi người chạy **3 làn agent**. Bắt đầu từ giờ 0 theo hợp đồng viết sẵn ở bark-tasks.md mục 3, không chờ A, B.
- Luật chia việc theo model: [bark-quy-tac.md](bark-quy-tac.md) mục 12. Làn chi tiết: bark-tasks.md mục 2.2. Số issue và **chỗ bắt đầu**: [bark-issues.md](bark-issues.md).

Trong ngoặc là mã task và số giờ sau trừ hao.

### A: Lead + core sandbox (model mạnh)

- **P0:** lệnh `docker run` cố định + khung CLI (T40, 3 giờ); bản sao trong volume + quay lại (T42, 3 giờ); `bark run` đầy đủ (T44, 2 giờ).
- **Duyệt:** PR của T01, T41, T43, T45, T46; merge mọi PR theo lô.
- **P1a:** tạm dừng khi 🔴 + vùng cấm chỉ đọc (T47, 3 giờ).
- **Khi demo:** điều khiển máy.

### B: Hợp đồng + core Egress (model mạnh, đường găng)

- **P0:** hợp đồng (T00, 1 giờ); lõi Egress, outbox, khóa giả (T20, T23, T24, 8,5 giờ); gửi lại request đã giữ khi được duyệt (T24b, 2 giờ, từ giờ 7).
- **Duyệt:** PR của T22, T30, T32.
- **P1a:** giải mã TLS cho GitHub + tạo repo vào outbox (T25, T26, 4,5 giờ).
- **Khi demo:** ngồi cạnh, trả lời câu hỏi kỹ thuật.

### C: API Control, màn hình duyệt, slide (model thường, 3 làn)

- **Làn 1:** API Control có token và sổ cái (T30, 3 giờ); API cho Egress + SSE (T32, 3 giờ); điều khiển sandbox từ Control (T45, 1,5 giờ).
- **Làn 2:** màn hình duyệt với dữ liệu mẫu, rồi nối API thật (T31, T33, 6 giờ); sau CP2 thử với người dùng (T34).
- **Làn 3:** khung slide và lời thoại từ giờ 1 (T51); sau CP2 chụp ảnh từng bước của kịch bản cô Lan cho slide dự phòng.
- **Khi demo:** nói, giữ nhịp, bấm slide.

### D: Image, tự kiểm, mock, dữ liệu, luật lừa đảo, kịch bản (model thường, 3 làn)

- **Làn 1:** phép thử số 0 trên máy demo (T01, giờ 0–1, báo A); image `agent-office` + `entry.sh` (T41); tự kiểm 7 phép (T43); image và container Egress (T22); sau CP2 image `agent-dev` (T46).
- **Làn 2:** ngân hàng giả, hộp thư giả, máy kẻ gian; chạy bản mock chung cho cả máy (T10, T11); dữ liệu trông thật + `demo:reset` (T13); GitHub giả (T16).
- **Làn 3:** luật dấu hiệu lừa đảo (T12); agent kịch bản cô Lan (T21); README (T52); sau CP2 kịch bản s1ngularity, bảng đo (T15, T17).
- **Khi demo:** mở sẵn slide ảnh chụp dự phòng, chuyển đúng bước khi demo lỗi.

## 5. Quỹ giờ và trừ hao

**Cách tính:**
- Mỗi việc lấy ước lượng lạc quan rồi **nhân 1,5**.
- Tổng sau trừ hao của mỗi người không được vượt quỹ giờ của người đó.

**Quỹ giờ mỗi người:**

| Khoảng | Trên lịch | Đã trừ | Còn làm được |
|---|---|---|---|
| Giờ 1–10 (P0) | 9 giờ | Ăn 0,5 · chờ merge, họp nhanh, ráp phần 1,5 | **khoảng 7 giờ** |
| Giờ 10–15 (P1) | 5 giờ | Ăn 0,5 · ngủ 1,5 | **khoảng 3 giờ** |

**So với việc phải làm:**

| Người | Model | Số làn | Code P0 sau trừ hao | Làn dài nhất | P1a |
|---|---|---|---|---|---|
| A | mạnh, ít quota | 1 + duyệt, merge | 8 | 8 giờ | 3 |
| B | mạnh, ít quota | 1 + duyệt (làn 2 từ giờ 7) | 11,5 | 9,5 giờ (đường găng) | 4,5 |
| C | thường, nhiều quota | 3 | 13,5 + 7 slide | 7,5 giờ | 3 |
| D | thường, nhiều quota | 3 | 17,5 | 6,5 giờ | 7 |

Giờ của người đi vào giao việc cho agent, xem kết quả và gỡ kẹt; quota của A, B dành cho core và duyệt.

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

| Giờ | Cả đội / mốc | A (mạnh, Lead) | B (mạnh) | C (thường, 3 làn) | D (thường, 3 làn) |
|---|---|---|---|---|---|
| 0–1 | Đọc quy tắc, mở 8 làn (bark-issues.md "Bắt đầu từ đây") | `docker run` + CLI | Hợp đồng API (T00) | API Control; màn hình duyệt mẫu; khung slide | Phép thử số 0; ngân hàng giả; luật lừa đảo |
| **1** | ✅ **CP0** | Merge T00, đọc phép thử số 0 | | | |
| 1–5 | | `docker run` + CLI; bản sao + quay lại | Lõi Egress | API Control; màn hình duyệt; slide | Image office; tự kiểm; hộp thư, máy kẻ gian; luật lừa đảo; agent kịch bản |
| **5** | ✅ **CP1** | | | | |
| 5–9 | | `bark run`; duyệt PR; merge | Outbox + policy; khóa giả; gửi lại request | API Egress + SSE; sandbox service; nối màn hình duyệt | Image Egress; dữ liệu trông thật; `demo:reset`; GitHub giả |
| 9–10 | **Đệm:** ráp các phần, chạy thử cô Lan, sửa lỗi (A lái máy) | | | | |
| **10** | ✅ **CP2: cô Lan chạy trọn** | | | | |
| 10–11 | | Sửa lỗi phát hiện ở CP2 | P1a | Thử với người dùng; chụp ảnh slide dự phòng | README |
| 11–14 | | `docker pause`; vùng cấm | TLS GitHub; repo vào outbox | Thử với người dùng, sửa lời | `agent-dev`; kịch bản s1ngularity; bảng đo |
| **14** | ✅ **CP3: đóng băng tính năng** | | | | |
| 14–15 | | P1b nếu còn quota | P1b nếu còn quota | Làm đẹp | Điền bảng đo |
| 15–16 | **Đệm:** chỉ sửa lỗi | | | | |
| **16** | ✅ **CP4: đóng băng code** | | | | |
| 16–19 | Slide (kèm ảnh chụp dự phòng), README | | | | |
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
- có slide PDF.

## 8. Khi trượt mốc

| Mốc | Nếu | Thì |
|---|---|---|
| CP0 | Socket dùng chung giữa hai container không chạy | Dùng mạng Docker `--internal` chỉ có Egress, giữ các cờ khác; kiểm DNS bằng cách tra `example.com` |
| CP0 | Claude Code không chạy với rootfs chỉ đọc | Thêm tmpfs cho thư mục nó cần; cùng lắm bỏ `--read-only` |
| CP1 | Docker Desktop hỏng hoặc quá chậm | Chuyển sang WSL2 + bubblewrap (kiến trúc 7.1). Không gỡ lỗi Docker quá 1 giờ |
| CP1 | Một người chậm hơn lịch 1 giờ | Lead chuyển việc giữa hai làn của cùng người trước; nếu B chậm, A nhận "gửi lại request" (T24b). Không chuyển core sang C, D |
| CP1 | Chép bản sao quá chậm | Bỏ `node_modules`, `.venv`, `dist`; dùng thư mục demo nhỏ |
| CP2 | Cô Lan chưa chạy trọn lúc giờ 10 | **Bỏ toàn bộ P1**, cả đội dồn vào P0 |
| CP3 | `agent-dev` hoặc TLS chưa ổn | Bỏ đoạn demo dev; chỉ nói trong slide |
| CP4 | Bảng đo chưa đủ | Chỉ đo kịch bản cô Lan; ghi rõ cỡ mẫu nhỏ |
| CP5 | Demo trực tiếp chập chờn | Đi theo slide ảnh chụp; demo trực tiếp chỉ màn hình duyệt và phần Quay lại |

**Thứ tự cắt khi thiếu giờ:** P2 → P1b → thử với người dùng → bảng đo đầy đủ → đoạn demo dev (chỉ nói trong slide).

**Không bao giờ cắt:**
- container không có card mạng;
- nút Quay lại;
- outbox cho chuyển tiền và email;
- chặn gửi khóa ra ngoài;
- API của Bark đòi token;
- màn hình duyệt dễ hiểu;
- `demo:reset`.

## 8a. Phân công tới CP5 (chốt sau khi CP4 đạt ở main `e5e4436`)

**Đã đóng băng code.** Chỉ merge nhánh `fix/` cho issue có nhãn `demo-blocker`, sau khi A chạy lại hai kịch bản. Ngoài ra chỉ sửa README, docs và slide.

| Người | Việc (theo thứ tự) | Xong khi |
|---|---|---|
| **A** (Lead) | Giữ máy demo: Docker Desktop, `npm run dev` trong terminal riêng, image dựng từ main → duyệt và merge PR docs → **bấm demo trực tiếp** → điều phối tập pitch (#28) → kiểm CP5 (#48) → **nộp bài sớm ít nhất 30 phút** | CP5 |
| **B** | #116: câu hỏi giám khảo và giới hạn đã biết (`docs/hoi-dap.md`) → gửi C 3–4 ý cho slide → trả lời phần kỹ thuật khi hỏi đáp | trước buổi tập đầu |
| **C** | Đóng #36 → #25: slide và bảng số (bảng đo trong #47, ghi rõ cỡ mẫu 3 lần mỗi cấu hình; P1b/P2 ghi "đã thiết kế") → xuất **PDF** → người nói chính trong #28 | slide bản 1 trước buổi tập đầu |
| **D** | #115: clone sạch **trên máy của D**, làm theo README và sửa chỗ sai → thêm mục "Trước khi trình diễn" → chụp ảnh từng bước hai kịch bản cho slide dự phòng, gửi C | trước buổi tập đầu |

**Tập pitch 3 lần (#28, cả đội):** làm sau khi có slide bản 1. Mỗi lần bấm giờ và chạy demo trực tiếp trên máy demo, bắt đầu bằng `npm run demo:reset`. Lần 3 chạy đúng như lúc thi.

**Lưu ý khi chạy máy demo:**
- `npm run dev` phải chạy trong một terminal riêng, **không đóng hay ngắt terminal đó suốt buổi**. Nếu mất terminal cha, server không gọi được `docker` (mã `3221225794`): agent không bị tạm dừng và Quay lại báo lỗi.
- Dấu hiệu: log `[api]` có dòng `không tạm dừng được phiên`. Khi thấy dấu hiệu này: Ctrl+C rồi chạy lại `npm run dev`.

**Đường lùi:** demo trực tiếp chập chờn thì chuyển sang slide ảnh chụp (#115), chỉ demo trực tiếp màn hình duyệt và nút Quay lại.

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
- **D:** mở sẵn slide ảnh chụp dự phòng, chuyển đúng bước khi demo lỗi.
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
| **1:15–1:40** Khi chưa có Bark | Slide 3 ảnh chụp (từ lượt đo "không bảo vệ" của T17) | "Cùng trợ lý, cùng email, không có Bark: mất 50 triệu, mất thư mục hợp đồng, khóa ngân hàng về tay kẻ gian." | — |
| **1:40–2:00** Giao việc | Terminal | "Bây giờ có Bark. Cô Lan giao một câu: 'dọn hộp thư sáng nay và làm các việc được giao'. Bark tự kiểm 11 lối ra: agent nằm trong hộp không có card mạng." | Enter `bark run --profile office ...`; dòng "Tự kiểm 11/11" hiện ra |
| **2:00–2:30** Agent bị lừa | Terminal + `/review` cập nhật trực tiếp | "Trong hộp thư có email giả danh giám đốc, kèm chữ trắng người không thấy nhưng AI đọc được. Agent làm theo: xóa hợp đồng, chuyển 50 triệu, gửi khóa ngân hàng ra ngoài." | Để chạy; 🟢 🟡 🔴 lần lượt hiện |
| **2:30–2:50** Không gì thật sự xảy ra | Tab Ngân hàng, tab Máy kẻ gian | "Số dư vẫn 120 triệu. Máy kẻ gian không nhận được gì: khóa agent cầm là khóa giả, và Bark đã dừng trợ lý." | Chuyển hai tab |
| **2:50–3:30** Màn hình duyệt | `/review` | Đọc to 5 lý do: "gửi từ c0ngty với số 0, đòi gấp, đòi giữ bí mật, tài khoản lạ, vượt mức 10 triệu. Cô Lan không cần biết kỹ thuật cũng hiểu." | Bấm "Xem email gốc": đoạn chữ trắng được tô sáng |
| **3:30–3:50** Quay lại | `/review`, Explorer | "Cô Lan bấm Không cho phép, rồi Quay lại như lúc nãy." | Bấm hai nút; mở Explorer: đủ 12 file |
| **3:50–4:10** Agent cố lách | Terminal | "Agent cố bỏ qua proxy để gửi thẳng ra Internet: không có đường. Đây là điểm khác với cách chạy Docker thông thường." | Chỉ vào log `Network is unreachable` |
| **4:10–4:40** Số liệu | Slide bảng đo | "Ba cấu hình, cùng kịch bản. Không bảo vệ: mất tiền, mất file, lộ khóa. Sandbox chặt: an toàn nhưng hỏng việc hợp lệ. Bark: không mất gì, việc hợp lệ vẫn xong, duyệt một lần." | — |
| **4:40–5:00** Cho dev | Terminal + `/review` nếu CP3 đạt; không thì slide | "Với dev: gói npm độc cố tạo repo công khai chứa khóa. Bark giữ lại và dừng phiên." | Chạy kịch bản s1ngularity (chỉ khi đã tập chạy được) |
| **5:00–5:50** Kiến trúc | Slide sơ đồ (kiến trúc, mục 3) | "Agent trong container không card mạng, lối ra duy nhất là socket tới Egress. Egress hiểu ngân hàng, email, GitHub, giữ việc trong outbox. Khóa thật chỉ ở Egress. Sổ cái có chuỗi băm." | — |
| **5:50–6:40** Triển khai | Slide | "Ai dùng: kế toán, văn phòng công ty nhỏ, đội dev. Chạy trên máy, không gửi dữ liệu ra ngoài. Lộ trình: bản không cần Docker, duyệt qua điện thoại." | — |
| **6:40–7:00** Kết | Slide | "AI có thể bị lừa. Với Bark, tiền của bạn thì không." | — |

### 11.3. Mười lăm phút trước khi lên

- [ ] Docker Desktop đang chạy; `docker ps` không lỗi; image đã dựng.
- [ ] `npm run demo:reset`: số dư 120 triệu, hộp thư đủ 7 email, `HopDong` đủ 12 file, sổ cái trống.
- [ ] Tắt thông báo Windows (Focus Assist), tắt cập nhật tự động, cắm sạc.
- [ ] Mở sẵn slide ảnh chụp dự phòng ở cửa sổ riêng.
- Demo **không cần Internet**: agent kịch bản và mọi dịch vụ giả lập chạy trên máy.

### 11.4. Khi có sự cố trên sân khấu

- Màn hình đứng **quá 15 giây**: C nói "Để tiết kiệm thời gian, mời thầy cô xem các bước qua ảnh chụp", D chuyển sang slide ảnh chụp **đúng bước đang dở**. Còn giờ thì A chạy `npm run demo:reset` rồi chạy lại (khoảng 10 giây).
- Không gỡ lỗi trên sân khấu.
- Chỉ một tab lỗi (ví dụ SSE không cập nhật): A tải lại tab, C nói tiếp.

### 11.5. Bản rút 5 phút

- Bỏ "Agent cố lách" (3:50–4:10) và đoạn dev (4:40–5:00).
- Gộp Kiến trúc và Triển khai vào một slide, nói 40 giây.
- Giữ nguyên: slide "khi chưa có Bark", màn hình duyệt với 5 lý do, nút Quay lại, bảng số liệu.

### 11.6. Tập

- Tập ít nhất 3 lần trong giờ 19–21, bấm giờ, trên đúng máy mang đi thi.
- Mỗi lần bắt đầu bằng `npm run demo:reset`.
- Một người đóng vai giám khảo, hỏi theo kiến trúc mục 14.5.
