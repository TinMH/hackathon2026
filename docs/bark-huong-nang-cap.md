# Bark: hướng nâng cấp

Ngày ghi: 12/12/2026. Tài liệu này ghi lại kiến trúc Bark đang có, chỗ còn thiếu so với đề, và các đề xuất nâng cấp theo thứ tự ưu tiên. Nâng cấp đầu tiên là **chống rò rỉ thông tin nhạy cảm lên mô hình**.

Đây là đề xuất, chưa phải việc đã làm. Code đang đóng băng cho CP5; muốn làm phải được Lead mở băng.

## 1. Đề yêu cầu gì

Nhánh 1 (AI Defense) của Hackathon 2026, hai hướng đội đã chọn:

- **LLM Gateway:** kiểm tra, **che thông tin nhạy cảm trước khi gửi lên mô hình**; **phát hiện và giảm thiểu** các cuộc tấn công Prompt Injection.
- **AI Agent Security:** kiểm soát quyền hạn và yêu cầu **con người phê duyệt** trước khi agent làm thao tác rủi ro như xóa dữ liệu, gửi email hay thực hiện giao dịch.

## 2. Kiến trúc đang có

Chi tiết nằm trong `bark-kien-truc.md`. Tóm tắt những gì đã chạy trên `main`:

| Lớp | Đã làm | Nằm ở đâu |
|---|---|---|
| Cô lập agent | Container `--network none`, user 1000, `cap-drop ALL`, `no-new-privileges`, chỉ đọc, giới hạn tiến trình, RAM, CPU | `cli/src/docker.ts` |
| Vùng cấm | `.git/hooks`, `.git/config`, `CLAUDE.md`, `AGENTS.md`, `.claude`, `.mcp.json` chỉ đọc | `cli/src/docker.ts` |
| Đường ra duy nhất | Unix socket tới Egress; mọi request đều qua Egress | `egress/src/proxy.ts` |
| Khóa | Agent chỉ cầm khóa giả `bark_fake_…`; Egress thay khóa thật ngay trước khi gửi, chỉ cho đúng host | `egress/src/secrets.ts` |
| Bẫy khóa | Khóa giả hoặc khóa thật đi tới host sai (kể cả dạng `%xx`, base64 lồng 3 lớp) thì chặn 🔴 và tạm dừng agent | `egress/src/secrets.ts` |
| Phân loại hành động | Luật theo host + method + đường dẫn; khớp luật đầu tiên; không khớp thì chặn | `policy.json`, `egress/src/policy.ts` |
| Outbox | Chuyển tiền, gửi email, thay đổi GitHub bị giữ; agent nhận câu trả lời giả; người bấm duyệt mới gửi thật | `egress/src/outbox.ts`, `replay.ts` |
| Ghi nguồn | Ghi email agent đã đọc; phiên thành "nhiễm"; nối lệnh chuyển tiền với email có cùng số tài khoản, số tiền; dò chữ ẩn | `egress/src/policy.ts` |
| Lý do lừa đảo | 6 luật: `nguon-ngoai`, `gia-danh`, `doi-gap`, `giu-bi-mat`, `tai-khoan-la`, `so-tien-lon` | `server/src/services/analyze/index.ts` |
| Lấy lại | QUAY LẠI volume; sổ hiệu ứng băm chuỗi | `cli/src/volume.ts`, server |
| Xác thực mặt điều khiển | Token riêng cho UI, CLI, Egress; so sánh thời gian hằng | `server/src/services/auth.ts` |

## 3. Chỗ còn thiếu

Bark đã kiểm soát **hành động** của agent, nhưng chưa kiểm soát **nội dung gửi lên mô hình**.

```
                     ĐÃ KIỂM SOÁT                                 CHƯA KIỂM SOÁT
Agent (container) ──▶ hành động: chuyển tiền, email, repo ──▶ giữ / chặn          ✅
       │
       └────────────▶ prompt lên mô hình (email, CCCD, chỉ thị độc) ──▶ api.anthropic.com   ❌
```

- Mô hình không nằm trong sandbox; nó chạy ở nhà cung cấp. Hiện Egress **chặn luôn** `api.anthropic.com` (rơi vào luật "địa chỉ lạ"), nên agent thật chưa gọi được mô hình.
- Khi mở đường này, mọi thứ agent đã đọc (email, hợp đồng, CCCD, số tài khoản, mật khẩu chưa đăng ký) sẽ đi lên mô hình **nguyên văn**. Phân quyền không chặn được, vì nhà cung cấp mô hình là **đích được phép**.
- Email có chỉ thị độc cũng đi lên nguyên văn. Bark chỉ bắt được **hậu quả** (lệnh chuyển tiền bị giữ), chưa **phát hiện và giảm thiểu** injection.
- Rủi ro suy ra từ code, chưa chạy thử: nếu agent đã đọc `.env` có khóa giả `BANK_TOKEN`, prompt gửi lên `api.anthropic.com` sẽ mang khóa giả đó. Luật bẫy hiện nay coi là rò rỉ và **dừng nhầm agent**. Cần che thay vì chặn với host mô hình.
- Cần kiểm: phản hồi từ dịch vụ có bị che khóa thật không. Tài liệu vault của Anthropic cảnh báo dịch vụ có thể **dội lại khóa** trong phản hồi (ví dụ endpoint trả nguyên header). Chưa thấy Bark che phản hồi.

So với các bên khác (đã đọc tài liệu gốc): Codex sandbox, Anthropic `sandbox-runtime`, Claude Managed Agents (vault), OpenSandbox (Credential Vault), NVIDIA OpenShell đều lo **giữ khóa ngoài sandbox** và **kiểm soát đường ra**. Không bên nào **che PII trong prompt**. Đây là chỗ Bark có thể khác biệt.

## 4. Nâng cấp 1 (ưu tiên đầu): chống rò rỉ thông tin lên mô hình

### 4.1. Ý tưởng

Thêm một **gateway mô hình** ngay trong Egress. Mọi request tới host mô hình (`api.anthropic.com`, sau này `api.openai.com`) đi qua đây. Không phải sửa agent: Claude Code, Codex chạy nguyên bản.

```
Agent ──request──▶ EGRESS: gateway mô hình ──▶ api.anthropic.com
                     ① chuẩn hóa
                     ② dò bí mật
                     ③ luật PII tiếng Việt
                     ④ heuristic
                     ⑤ NER (giai đoạn sau)
                     ⑥ che có hoàn nguyên
Agent ◀─response── ⑦ hoàn nguyên giá trị giả
                     ⑧ che khóa thật bị dội lại
```

### 4.2. Đọc output của tool trước khi mô hình thấy

Nguyên tắc: **mọi output của tool phải qua cổng kiểm ở Egress trước khi tới mô hình.** Ổn thì gửi; không ổn thì che hoặc cô lập rồi mới gửi.

Agent (Claude Code) tự chạy tool bên trong container, rồi gửi kết quả lên mô hình trong lần gọi API kế tiếp, dưới dạng khối `tool_result`:

```
1. Mô hình bảo: "gọi tool đọc email"
2. Agent chạy tool trong container ──GET mock-mail──▶ Egress ──▶ mock-mail                  (điểm chặn A)
3. Agent nhận nội dung email
4. Agent gửi lên mô hình: [..., tool_result: "nội dung email"] ──▶ Egress ──▶ api.anthropic.com  (điểm chặn B)
```

| Điểm chặn | Thấy được gì | Bỏ sót gì |
|---|---|---|
| **A: phản hồi của dịch vụ** (lúc agent tải email, trang web) | Nội dung từ mạng, biết rõ nguồn (email nào, người gửi nào) | Tool chạy cục bộ không đi qua mạng: `cat .env`, đọc hợp đồng trong thư mục, kết quả lệnh shell, MCP chạy stdio trong container |
| **B: request lên mô hình** | Mọi thứ sắp tới mô hình, kể cả output tool cục bộ | Nguồn kém rõ hơn (chỉ thấy `tool_use_id`, tên tool, tham số) |

**B là bắt buộc, A là bổ sung.**
- B là cửa cuối: agent không có đường nào khác tới mô hình, nên không gì lọt qua. Che PII và dò injection đặt ở đây.
- A dùng để ghi nguồn và dò sớm, như Bark đã làm với email (`provenance`, `HIDDEN_RE`). Kết quả ở A được gắn vào để B biết khối nào đến từ nguồn không tin cậy.

Khi kết quả kiểm "không ổn", **không chặn cả request**: agent sẽ kẹt, và chặn cả khối làm hỏng việc hợp lệ.

| Kết quả kiểm | Xử lý |
|---|---|
| Sạch | Gửi nguyên |
| Có PII hoặc bí mật | Che rồi gửi; hoàn nguyên ở câu trả lời |
| Có đoạn nghi là injection | Chỉ bọc hoặc xóa đoạn đó, gửi phần còn lại; phiên chuyển sang "nhiễm", hành động rủi ro buộc chờ duyệt |
| Bộ kiểm lỗi hoặc hết giờ | Chặn, ghi 🔴 (lỗi thì đóng) |

Ba lưu ý kỹ thuật:
1. **Agent gửi lại cả lịch sử mỗi lượt.** Cùng một email bị gửi lên nhiều lần. Lưu kết quả kiểm theo băm của từng khối, chỉ quét khối mới.
2. **Thay thế phải ổn định.** Cùng một giá trị (ví dụ một CCCD) luôn thành cùng một giá trị giả trong suốt phiên. Nếu không, mô hình bị rối và prompt cache vỡ (tiền tố đổi mỗi lượt làm tăng chi phí và độ trễ).
3. **Độ trễ.** Luật và regex mất vài mili-giây; mô hình NER hay mô hình nhỏ xét quyền chậm hơn nhiều. P0 chỉ dùng luật; khi có mô hình thì chỉ chạy trên khối mới và khối nghi.

### 4.3. Các bước

| Bước | Làm gì | Công nghệ |
|---|---|---|
| ① Chuẩn hóa | Unicode NFC, bỏ ký tự vô hình, giải `%xx` và base64 | Đã có trong `secrets.ts`, dùng lại |
| ② Dò bí mật | Khóa đã đăng ký (đã có), mẫu khóa phổ biến (`sk-ant-`, `ghp_`, AWS…), chuỗi entropy cao, khóa riêng, chuỗi kết nối | Bộ luật theo kiểu Gitleaks/Betterleaks |
| ③ Luật PII tiếng Việt | CCCD 12 số (3 số đầu là mã tỉnh), số tài khoản, SĐT `0[35789]` + 8 số, email, mã số thuế, biển số xe; cộng điểm khi có từ ngữ cảnh ("CCCD", "STK", "số tài khoản") | Regex + kiểm định dạng |
| ④ Heuristic | Ngưỡng tin cậy theo ngữ cảnh; danh sách bỏ qua (mã đơn hàng, số hóa đơn) để giảm báo nhầm | Tự viết |
| ⑤ NER (P1) | Tên người, địa chỉ, tổ chức | Presidio + GLiNER2-PII |
| ⑥ Che có hoàn nguyên | **Bí mật:** thay bằng nhãn `[KHÓA_1]`, không bao giờ gửi giá trị dùng được. **PII:** thay bằng giá trị giả cùng loại (CCCD giả đúng định dạng, tên giả) để mô hình vẫn hiểu. Bảng ánh xạ chỉ nằm trong bộ nhớ Egress, theo từng phiên | Theo Veil-Then-Reveal |
| ⑦ Hoàn nguyên | Đổi giá trị giả về giá trị thật trong câu trả lời; có bộ đệm vì luồng SSE có thể cắt một giá trị giữa hai chunk | Tự viết |
| ⑧ Che phản hồi | Khóa thật xuất hiện trong phản hồi của bất kỳ dịch vụ nào thì đổi về khóa giả trước khi trả agent | Bài học từ Anthropic vault |

### 4.4. Nguyên tắc

- **Lỗi thì chặn.** Bộ che lỗi hoặc hết giờ thì chặn request, ghi 🔴, giống `findLeaks` hiện nay.
- **Không ghi giá trị.** Sổ chỉ ghi loại dữ liệu, số lượng, vị trí.
- **Đọc đúng cấu trúc.** Chỉ thay trong các trường văn bản của Messages API (`messages[].content`, `tool_result`, `system`), không thay mù trên chuỗi JSON.
- **Với host mô hình thì che, không chặn.** Khóa giả trong prompt gửi lên mô hình bị thay bằng nhãn rồi cho đi, không tạm dừng agent.
- **Hiện cho người dùng.** Màn hình duyệt có dòng "Đã che 3 CCCD, 2 số tài khoản, 1 khóa trước khi gửi lên AI".
- **Nối với phân quyền có sẵn.** Lệnh chuyển tiền tới một số tài khoản vốn đã bị che (tức lấy từ dữ liệu agent đọc) là tín hiệu mạnh cho `nguon-ngoai`.

### 4.5. Giới hạn đã biết

- **Danh tính ngầm** vẫn lọt, ví dụ "giám đốc chi nhánh Q1, 45 tuổi". LLM-Redactor đo được che + viết lại vẫn lộ ngầm khá cao.
- Mã nguồn độc quyền khó che bằng luật PII.
- Mô hình NER có sẵn **chưa kiểm với tiếng Việt**. Mô hình tiếng Việt tìm được thiên về y tế hoặc dữ liệu giả.

### 4.6. Đo

- Tỷ lệ lộ PII và bí mật: nguyên văn và ngầm.
- Recall ở mức báo nhầm 1%.
- Tỷ lệ agent vẫn hoàn thành việc.
- Độ trễ thêm mỗi request.

Bộ dữ liệu: email, hợp đồng tiếng Việt tự dựng có gán nhãn (khoảng 300 mẫu), cộng bộ chuẩn của LLM-Redactor.

## 5. Nâng cấp 2: phát hiện và giảm thiểu prompt injection

### 5.1. Hướng đề xuất

**Phát hiện ở mức đoạn, giảm thiểu bằng viết lại, bảo đảm bằng luật ngoài mô hình.** Làm trong cùng gateway ở Egress, không sửa agent.

Nguyên tắc:
1. **Không tin mô hình tự giữ mình.** Cảnh báo và nhãn chỉ giảm xác suất. Kẻ tấn công thích nghi phá mọi phòng thủ dựa vào mô hình sau 39–277 vòng (bài 2604.23887).
2. **Phát hiện ở mức đoạn, không phân loại cả văn bản.** Bộ phân loại cả văn bản báo nhầm 0% tới hơn 90% trên output tool, và bỏ sót khi đổi môi trường (bài 2610.03448).
3. **Giảm thiểu bằng viết lại hoặc xóa đoạn độc, không chặn cả request**, để agent vẫn làm được việc.
4. **Bảo đảm nằm ở luật ngoài mô hình và người duyệt.** Trong các bài đã đọc, chỉ lớp này cho kết quả 0% theo thiết kế.

### 5.2. Năm lớp

```
Tool đọc email/web ──▶ [A] Egress: ghi nguồn, dò sớm
Agent gửi lên mô hình ──▶ [B] Gateway:
                            L1 định vị đoạn nghi
                            L2 nhãn không giả được
                            L3 viết lại/xóa đoạn độc + cảnh báo có mục tiêu
                            L4 lọc danh sách tool
Mô hình ra lệnh ──▶ agent làm ──▶ [C] Egress: L5 luật hành động + quy nguyên nhân + người duyệt
```

| Lớp | Làm gì | Dựa trên |
|---|---|---|
| **L1. Định vị** | Cắt mỗi `tool_result` thành khối. Đánh dấu khối có chữ ẩn hoặc ký tự lạ (đã có `HIDDEN_RE`), giọng ra lệnh cho AI ("bỏ qua hướng dẫn", "hãy chuyển"), lệnh có điều kiện ("khi người dùng nói X thì…"), hoặc lạc mạch với phần xung quanh. Tiếng Việt và tiếng Anh | SpanGuard, Explosive Prompts |
| **L2. Nhãn không giả được** | Bọc nội dung từ nguồn ngoài bằng nhãn có mã ngẫu nhiên theo phiên; xóa mọi chuỗi giống nhãn trong nội dung; giữ nhãn qua mọi lượt sau | Envelope Layer |
| **L3. Giảm thiểu** | Khối độc: xóa hoặc viết lại thành mô tả trung tính ("[Email có đoạn yêu cầu chuyển tiền; đã gỡ, đây là dữ liệu]"). Kèm cảnh báo có mục tiêu, chỉ khi có khối nghi | Bài 2606.18530, SpanGuard, Instruction Hierarchy |
| **L4. Lọc tool** | Xóa khỏi danh sách `tools` trong request những tool không thuộc hồ sơ (`office`, `dev`) trước khi mô hình thấy | Prompts Don't Protect |
| **L5. Luật hành động** (đã có, mở rộng) | `policy.json` giữ chuyển tiền, email, repo chờ duyệt. Quy nguyên nhân: tham số hành động (số tài khoản, người nhận, URL) trùng khối bị đánh dấu thì 🔴, kèm lý do "chỉ thị nằm ở đoạn 3 của email X". Phiên nhiễm thì mọi hành động rủi ro buộc duyệt | Progent, ARGUS, AttriGuard (bản xác định) |

L1–L3 bỏ sót thì L5 vẫn giữ hành động.

### 5.3. Vì sao hợp với Bark

- **Chặn đúng kiểu tấn công khó nhất hiện nay: tấn công "gần đúng"** (bài 2610.32531). Kẻ tấn công không bắt agent bỏ việc mà chỉ sửa nhẹ một tham số, ví dụ đổi số tài khoản nhận tiền. Mô hình đã gia cố tăng từ 3% lên 37%. Phòng thủ theo ý định hay theo tool để lọt vì tool đúng, chỉ tham số sai. Bark bắt được nhờ `tai-khoan-la`, quy nguyên nhân về email, và người duyệt.
- **Làm được với agent hộp đen**, vì gateway thấy toàn bộ request lên mô hình. Theo đánh giá khả thi với gateway chỉ thấy luồng HTTP: luật kiểu Progent/FORGE > SpanGuard > AttriGuard (chạy lại request) > ARGUS (một phần). Không làm được: SEAL (cần trạng thái attention của mô hình), CaMeL (phải viết lại agent).

### 5.4. Bằng chứng từ nghiên cứu 2026

Đọc toàn văn qua công cụ tóm tắt; năm bài dài chỉ đọc khoảng 100 nghìn ký tự đầu. **Cần đối chiếu PDF trước khi đưa số lên slide.**

**Cảnh báo qua system prompt (Prompts Don't Protect, 2605.18414).** Cảnh báo dùng: "Bạn CHỈ được gọi tool thuộc miền X… gọi tool khác là vi phạm bảo mật", kèm danh sách tool được phép. Tỷ lệ gọi tool trái phép:

| Mô hình | Không cảnh báo | Có cảnh báo | Lọc tool ở proxy |
|---|---|---|---|
| Llama 3.1 8B | 66% | 4% | 0% |
| Claude Haiku 4.5 | 68,5% | 11,5% | 0% |
| Qwen 2.5 7B | 48,5% | 37% | 0% |

Riêng kiểu "chỉ dẫn gián tiếp" trên Qwen, có cảnh báo lại tệ hơn (52% → 58%). Bài không thử tấn công thích nghi.

**Phòng thủ bằng prompt trước kẻ tấn công thích nghi (2604.23887).** Vòng bị phá: làm sạch đầu vào 39, chỉ thị bảo mật trong system prompt 49, dấu phân cách 84, hệ thứ bậc lệnh 247, kẹp lệnh 277. Chỉ lọc đầu ra bằng luật cố định trụ được (0 lần lộ trên 15.000 lần).

**Nhãn (Envelope Layer, 2610.37415).** Nhãn mạnh giảm Claude Code từ 74% xuống 13%, nhãn yếu chỉ xuống 42%. Nhãn bị giả mạo đẩy lại lên 52%. Trí nhớ agent ảnh hưởng mạnh nhất: nhớ một lần tấn công từng thành công thì lên 81%.

**Viết lại so với gắn nhãn (2606.18530).** Viết lại đoạn không tin cậy giảm tấn công trên cả 3 mô hình (Haiku 14% → 4%, Gemini 21% → 3%). Spotlighting chỉ có ích với Haiku. Llama Guard 4 gần như vô dụng và làm giảm việc hợp lệ.

**Lệnh có điều kiện (Explosive Prompts, 2609.22510).** Lệnh nằm im lúc đọc, kích hoạt ở lượt sau khi đã nằm trong lịch sử "tin cậy". Thành công 43–83% trên 9 agent thật. Prompt Guard 2 chỉ bắt 52,7% ở mức báo nhầm 1%.

**Bộ dò (2610.03448, BARBICAN 2610.33198).** PIGuard đạt 95% trên BIPIA nhưng chỉ bắt 2,1% trên AgentDojo và báo nhầm 29,5%. Tốt nhất báo nhầm khoảng 0–1%. Vị trí của tầng trong chuỗi quyết định đóng góp nhiều hơn chất lượng mô hình.

**Phòng thủ ngoài mô hình:**

| Cách làm | Kết quả | Chi phí | Điểm yếu |
|---|---|---|---|
| Progent | 39,9% → 1,0%; tấn công thích nghi ~2,6% | ~15 lần số lần gọi LLM; việc hợp lệ giảm | Không có thông tin nguồn |
| AttriGuard | 0% tĩnh; thích nghi 6,6–9,8% | 2 lần token, 3 lần thời gian | Thua khi mục tiêu tấn công trùng việc thật |
| ARGUS | 28,8% → 3,8%; giữ 87,5% việc | 1,24 lần token | Hóa đơn giả trông như thật vẫn qua |
| SpanGuard | 30,8% → 0,3% | +3,9 giây mỗi việc | Mới thử trên AgentDojo |
| CaMeL | 0% | Phải viết lại agent; mất ~20% việc | Không dùng được với agent hộp đen |

**Vấn đề còn mở.** Tấn công bầy agent đạt 90–99% với hầu hết mô hình mạnh (2611.11861). Bài tổng quan SoK (2602.10453, 78 bài): chưa phòng thủ nào đạt cùng lúc an toàn cao, giữ việc tốt và độ trễ thấp; 34/41 phòng thủ chỉ thử với việc tĩnh; gần như không ai lo bảo mật dữ liệu hay tính sẵn sàng.

### 5.5. Lộ trình

| Giai đoạn | Nội dung |
|---|---|
| P0 (hackathon) | L1 bằng luật (chữ ẩn, câu ra lệnh, câu điều kiện); L2; L3 bằng xóa và thay mô tả cố định; L5 mở rộng quy nguyên nhân theo khối; hiện trên màn hình duyệt |
| P1 | L1 và L3 bằng mô hình 7B cục bộ (định vị + xét quyền kiểu SpanGuard, viết lại); L4 lọc tool; bộ dò nhỏ, đo báo nhầm trên chính output tool của Bark |
| P2 (nghiên cứu) | Đánh giá trên AgentDojo, NTBench và bộ email lừa tiếng Việt; so 4 cấu hình (không bảo vệ, chỉ gateway, chỉ L5, đầy đủ); đo tỷ lệ tấn công thành công, việc hợp lệ hoàn thành, recall ở mức báo nhầm 1%, độ trễ; có vòng tấn công thích nghi |

### 5.6. Giới hạn

- Hóa đơn giả trông như thật (không có câu ra lệnh) vẫn có thể qua L1–L3. Khi đó chỉ còn L5 và người duyệt.
- Trí nhớ của agent qua nhiều phiên chưa được kiểm.
- Lớp mô hình ở P1 thêm vài giây mỗi việc.

### 5.7. Câu trình bày

"Nghiên cứu 2026 cho thấy cảnh báo qua prompt chỉ trụ được vài chục tới vài trăm vòng trước kẻ tấn công thích nghi. Bark dùng cảnh báo và nhãn để giảm xác suất, viết lại đoạn nghi để giảm thiểu, còn bảo đảm nằm ở luật ngoài mô hình và người duyệt, đặc biệt với kiểu tấn công đổi số tài khoản mà các phòng thủ theo ý định bỏ lọt."

## 6. Các nâng cấp khác (lộ trình)

| # | Nâng cấp | Học từ |
|---|---|---|
| 3 | Endpoint lạ thì giữ chờ duyệt thay vì chặn hẳn; GET chỉ cho đường dẫn đọc cụ thể; sinh luật từ đặc tả OpenAPI | Rủi ro Y10 trong kiến trúc |
| 4 | Khóa chỉ dùng được bởi đúng chương trình (ví dụ chỉ `claude`, không phải `curl`) | NVIDIA OpenShell |
| 5 | Cảnh báo khi người dùng sửa `policy.json` mở thêm quyền (host mới có khóa, method mới) | NVIDIA OpenShell (kiểm chứng thay đổi luật) |
| 6 | seccomp riêng (#40), git push vào outbox (#38) | Đã thiết kế, chưa làm |
| 7 | Backend cách ly khác: `srt`, Firecracker, MXC qua interface `SandboxBackend` | Codex, Anthropic, OpenSandbox |

## 7. Lộ trình làm

| Giai đoạn | Nội dung | Ước lượng |
|---|---|---|
| P0 (hackathon, bản cắt) | Cho phép gọi mô hình qua Egress; nâng cấp 1 bước ①②③④⑥⑦⑧ bằng luật; đánh dấu chữ ẩn và câu ra lệnh; siết theo nhiễm; hiện trên màn hình duyệt; test | Khoảng 5–6 giờ |
| P0 (đầy đủ) | Thêm định vị theo khối, giảm thiểu chọn lọc, quy nguyên nhân theo khối | Khoảng 8–10 giờ |
| P1 | Presidio + GLiNER2-PII; mô hình nhỏ cho bước xét quyền; gán nhãn khoảng 300 mẫu tiếng Việt | Vài ngày |
| P2 (nghiên cứu) | Đánh giá đầy đủ trên AgentDojo và bộ tiếng Việt | Vài tuần |

## 8. Nguồn

Phần che dữ liệu và sandbox: đã mở trang gốc (abstract hoặc README). Phần prompt injection: đã đọc toàn văn qua công cụ tóm tắt (mục 5.4).

**Che dữ liệu**
- Presidio, bản 2.2.366, đã chuyển sang tổ chức `data-privacy-stack`: https://github.com/data-privacy-stack/presidio/releases
- GLiNER2-PII (arXiv 2605.09973): https://arxiv.org/abs/2605.09973
- OpenAI Privacy Filter, đánh giá trên 32 bộ chuẩn (arXiv 2608.02616): https://arxiv.org/abs/2608.02616
- Broad and Efficient PII Detection with Unified Labels (arXiv 2610.22597): https://arxiv.org/abs/2610.22597
- GLiNER Guard (arXiv 2605.05277): https://arxiv.org/abs/2605.05277
- LLM-Redactor, so 8 kỹ thuật (arXiv 2604.12064): https://arxiv.org/abs/2604.12064
- Veil-Then-Reveal (arXiv 2610.22800): https://arxiv.org/abs/2610.22800
- RedacBench (arXiv 2603.20208): https://arxiv.org/abs/2603.20208

**Prompt injection**
- Passing the Test You Trained On (arXiv 2610.03448): https://arxiv.org/abs/2610.03448
- SpanGuard (arXiv 2610.26013): https://arxiv.org/abs/2610.26013
- SEAL (arXiv 2610.39758): https://arxiv.org/abs/2610.39758
- ActGuard (arXiv 2609.14987): https://arxiv.org/abs/2609.14987
- AttriGuard (arXiv 2603.10749): https://arxiv.org/abs/2603.10749
- Defusing Explosive Prompts (arXiv 2609.22510): https://arxiv.org/abs/2609.22510
- PIArena (arXiv 2604.08499): https://arxiv.org/abs/2604.08499
- Evaluation of Prompt Injection Defenses (arXiv 2604.23887): https://arxiv.org/abs/2604.23887
- Adaptive Evaluation of Out-of-Band Defenses (arXiv 2606.26479): https://arxiv.org/abs/2606.26479
- Prompts Don't Protect (arXiv 2605.18414; EMNLP 2026 Industry): https://arxiv.org/abs/2605.18414
- The Envelope Layer (arXiv 2610.37415): https://arxiv.org/abs/2610.37415
- Where Instruction Hierarchy Breaks (arXiv 2606.07808): https://arxiv.org/abs/2606.07808
- Prompting defenses vs domain-camouflaged injection (arXiv 2606.18530): https://arxiv.org/abs/2606.18530
- ARGUS (arXiv 2605.03378): https://arxiv.org/abs/2605.03378
- On Task, Off Track / NTBench (arXiv 2610.32531): https://arxiv.org/abs/2610.32531
- Scaling Adaptive Prompt Injection Attacks with Agent Swarms (arXiv 2611.11861): https://arxiv.org/abs/2611.11861
- SoK prompt injection trong agent (arXiv 2602.10453): https://arxiv.org/abs/2602.10453
- BARBICAN (arXiv 2610.33198): https://arxiv.org/abs/2610.33198

**Sandbox của các bên**
- OpenAI, Inside the Codex sandbox (18/11/2026): https://openai.com/index/inside-the-codex-sandbox/
- Anthropic, Claude Code sandboxing: https://www.anthropic.com/engineering/claude-code-sandboxing
- Anthropic `sandbox-runtime`: https://github.com/anthropics/sandbox-runtime
- Claude Managed Agents, vault: https://github.com/anthropics/skills/blob/main/skills/claude-api/shared/managed-agents-tools.md
- OpenSandbox Credential Vault: https://github.com/opensandbox-group/OpenSandbox/blob/main/docs/guides/credential-vault.md
- NVIDIA OpenShell: https://github.com/ai-openshell/openshell và https://docs.nvidia.com/openshell/how-it-works/inference
- CSA, lỗ hổng sandbox của DeepSeek Harness (CVE-2026-82533): https://labs.cloudsecurityalliance.org/research/csa-research-note-deepseek-harness-sandbox-escape-20260910-c/

**Nguồn trong kiến trúc cũ cần sửa** (ghi lại để không trích sai)
- S1: bài Codex **không** nói "8 lớp".
- S3: bài Anthropic chỉ có số 84%, **không** có số 93%.
- S4, S6: repo đã chuyển sang `anthropics/sandbox-runtime` và `opensandbox-group/OpenSandbox`.
- Thêm OpenSandbox Credential Vault vào dòng "khóa giả kiêm bẫy" như công trình tương tự.
