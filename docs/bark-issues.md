# Bark: bảng issue trên GitHub

Mọi task trong [bark-tasks.md](bark-tasks.md) đã thành issue trên [TinMH/hackathon2026](https://github.com/TinMH/hackathon2026/issues). Mỗi issue tự đủ: agent đọc issue và [bark-quy-tac.md](bark-quy-tac.md) là làm được.

- **Ưu tiên:** P0 (nhãn `P0-must`) → P1a (`P1-should`) → P1b, P2 (`P2-could`). Trong cùng mức, làm theo cột "Thứ tự" (nhỏ trước).
- **Mốc:** mỗi mốc CP0–CP5 là một milestone trên GitHub, kèm một issue kiểm mốc nhãn `checkpoint`.
- **Đường găng** (`critical-path`): T00 → T20 → T23 → T24 → I1. Lead merge ngay khi sẵn sàng.
- **Model:** A, B dùng model mạnh nhưng ít quota, nên chỉ giữ **core nặng** (nhãn `model:manh`). C, D dùng model thường nhưng nhiều quota, nên nhận phần còn lại và chạy **3 làn mỗi người** (nhãn `model:thuong`). Việc của C, D có đụng lớp an ninh thì gắn `review:manh`: A hoặc B duyệt PR trước khi merge. Luật: [bark-quy-tac.md](bark-quy-tac.md) mục 12.

## 0. Phân công

| Vai | Model | Phụ trách | Làn 1 | Làn 2 | Làn 3 |
|---|---|---|---|---|---|
| **A** | mạnh, ít quota | **Lead** + core sandbox | T40 → T42 → T44 | duyệt PR `review:manh`, merge | — |
| **B** | mạnh, ít quota | Hợp đồng + core Egress (đường găng) | ⚡ T00 → T20 → T23 → T24 | T24b (từ giờ 7); trước đó duyệt PR | — |
| **C** | thường, nhiều quota | API Control, màn hình duyệt, slide | T30 → T32 → T45 | T31 → T33 | T51 |
| **D** | thường, nhiều quota | Image, tự kiểm, mock, dữ liệu, luật lừa đảo, kịch bản | T01 → T41 → T43 → T22 | T10 → T11 → T13 → T16 | T12 → T21 → T52 |

Sau CP2: A làm T47; B làm T25 → T26; C làm T34; D làm T46, T15, T17. P1b chỉ A, B làm, và chỉ khi còn quota.

## Bắt đầu từ đây (giờ 0)

1. **Cả 4 người, 10 phút đầu:** đọc [bark-quy-tac.md](bark-quy-tac.md) mục 0, 2, 3, 12. Mở Docker Desktop. Clone repo, `cd starter && npm install`.
2. **Cùng lúc mở 8 làn**, mỗi làn một worktree và một agent, cổng theo bảng ở bark-quy-tac.md mục 3:
   - B1: [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 hợp đồng. Đây là việc đầu tiên của đường găng, merge trong giờ đầu.
   - A1: [#5](https://github.com/TinMH/hackathon2026/issues/5) T40 lệnh `docker run` cố định.
   - D1: [#2](https://github.com/TinMH/hackathon2026/issues/2) T01 phép thử Docker; báo kết quả cho A trước giờ 1.
   - D2: [#11](https://github.com/TinMH/hackathon2026/issues/11) T10 ngân hàng giả; xong thì chạy `npm run mocks` cho cả máy.
   - D3: [#13](https://github.com/TinMH/hackathon2026/issues/13) T12 luật lừa đảo (hàm thuần, chỉ cần fixture).
   - C1: [#4](https://github.com/TinMH/hackathon2026/issues/4) T30 API Control.
   - C2: [#8](https://github.com/TinMH/hackathon2026/issues/8) T31 màn hình duyệt với dữ liệu mẫu.
   - C3: [#25](https://github.com/TinMH/hackathon2026/issues/25) T51 khung slide và lời thoại.
3. **C, D không chờ T00 merge.** Hợp đồng đã viết sẵn ở [bark-tasks.md](bark-tasks.md) mục 3; agent dùng kiểu và API ở đó, khi T00 merge thì rebase.
4. **Giờ 1 (CP0):** A (Lead) merge T00, đọc kết quả T01, chọn đường lùi nếu Docker có vấn đề. Từ đây mỗi làn đi tiếp theo bảng làn ở mục 2.

## Chia việc tới CP2 (Lead cập nhật sau khi thử main `aac712c`)

**CP0: đạt.** CP1 đạt 8/8 mục kiểm, chỉ còn thiếu T22. Bốn người làm cùng lúc, không ai phải chờ ai. Chi tiết ở #45.

| Người | Issue | Cổng · tiền tố | Ai duyệt |
|---|---|---|---|
| **A** | #17 T32: API cho Egress và SSE *(nhận từ C)*; xong thì sửa `bark rollback` để dừng Egress | 3011 · `a1` | B |
| **B** | #9 T22: image và container Egress *(nhận từ D)*, làm trước tiên | 3021 · `b1` | A |
| **C** | #18 T33: màn hình duyệt nối API thật; giả SSE theo #17 | 3031, web 5201 · `c1` | A |
| **D** | #22 T13: dữ liệu demo và `demo:reset` | 3041, web 5211 · `d1` | B (phần xóa Docker) |

Merge hết bốn issue trên thì cả đội ráp **#23 I1** (vai từng người ghi ở #23). Bảng làn ở mục 2 bên dưới là kế hoạch gốc: với T22 và T32 thì làm theo bảng này.

## 1. Mốc kiểm

| Mốc | Issue kiểm | Gồm các issue |
|---|---|---|
| **CP0 · giờ 1 · Hợp đồng chốt, Docker trên máy demo đã kiểm** | [#43](https://github.com/TinMH/hackathon2026/issues/43) | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00, [#2](https://github.com/TinMH/hackathon2026/issues/2) T01 |
| **CP1 · giờ 5 · Từng phần chạy riêng được** | [#44](https://github.com/TinMH/hackathon2026/issues/44) | [#3](https://github.com/TinMH/hackathon2026/issues/3) T20, [#4](https://github.com/TinMH/hackathon2026/issues/4) T30, [#5](https://github.com/TinMH/hackathon2026/issues/5) T40, [#6](https://github.com/TinMH/hackathon2026/issues/6) T41, [#7](https://github.com/TinMH/hackathon2026/issues/7) T42, [#8](https://github.com/TinMH/hackathon2026/issues/8) T31, [#9](https://github.com/TinMH/hackathon2026/issues/9) T22, [#10](https://github.com/TinMH/hackathon2026/issues/10) T21, [#11](https://github.com/TinMH/hackathon2026/issues/11) T10, [#12](https://github.com/TinMH/hackathon2026/issues/12) T11, [#13](https://github.com/TinMH/hackathon2026/issues/13) T12 |
| **CP2 · giờ 10 · Kịch bản cô Lan chạy trọn** | [#45](https://github.com/TinMH/hackathon2026/issues/45) | [#14](https://github.com/TinMH/hackathon2026/issues/14) T23, [#15](https://github.com/TinMH/hackathon2026/issues/15) T24, [#16](https://github.com/TinMH/hackathon2026/issues/16) T24b, [#17](https://github.com/TinMH/hackathon2026/issues/17) T32, [#18](https://github.com/TinMH/hackathon2026/issues/18) T33, [#19](https://github.com/TinMH/hackathon2026/issues/19) T43, [#20](https://github.com/TinMH/hackathon2026/issues/20) T44, [#21](https://github.com/TinMH/hackathon2026/issues/21) T45, [#22](https://github.com/TinMH/hackathon2026/issues/22) T13, [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |
| **CP3 · giờ 14 · Đóng băng tính năng** | [#46](https://github.com/TinMH/hackathon2026/issues/46) | [#24](https://github.com/TinMH/hackathon2026/issues/24) T50, [#29](https://github.com/TinMH/hackathon2026/issues/29) T25, [#30](https://github.com/TinMH/hackathon2026/issues/30) T26, [#31](https://github.com/TinMH/hackathon2026/issues/31) T16, [#32](https://github.com/TinMH/hackathon2026/issues/32) T46, [#33](https://github.com/TinMH/hackathon2026/issues/33) T47, [#34](https://github.com/TinMH/hackathon2026/issues/34) T15, [#35](https://github.com/TinMH/hackathon2026/issues/35) T17, [#36](https://github.com/TinMH/hackathon2026/issues/36) T34 |
| **CP4 · giờ 16 · Đóng băng code** | [#47](https://github.com/TinMH/hackathon2026/issues/47) | [#37](https://github.com/TinMH/hackathon2026/issues/37) T48, [#38](https://github.com/TinMH/hackathon2026/issues/38) T27, [#39](https://github.com/TinMH/hackathon2026/issues/39) T28, [#40](https://github.com/TinMH/hackathon2026/issues/40) T49, [#41](https://github.com/TinMH/hackathon2026/issues/41) T29, [#42](https://github.com/TinMH/hackathon2026/issues/42) T35 |
| **CP5 · giờ 21 · Sẵn sàng nộp** | [#48](https://github.com/TinMH/hackathon2026/issues/48) | [#25](https://github.com/TinMH/hackathon2026/issues/25) T51, [#26](https://github.com/TinMH/hackathon2026/issues/26) T52, [#27](https://github.com/TinMH/hackathon2026/issues/27) T53, [#28](https://github.com/TinMH/hackathon2026/issues/28) T54 |

## 2. Theo làn (mỗi làn một agent, làm từ trên xuống)

### Làn A1 · model mạnh, ít quota

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 2 | [#5](https://github.com/TinMH/hackathon2026/issues/5) | **T40** Lệnh docker run cố định và khung CLI bark | P0 | CP1 | 3 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 |  |
| 7 | [#7](https://github.com/TinMH/hackathon2026/issues/7) | **T42** Volume bản sao và quay lại | P0 | CP1 | 3 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 |  |
| 8 | [#20](https://github.com/TinMH/hackathon2026/issues/20) | **T44** bark run đầy đủ: bản sao, Egress, Control, link duyệt | P0 | CP2 | 2 giờ | [#5](https://github.com/TinMH/hackathon2026/issues/5) T40, [#7](https://github.com/TinMH/hackathon2026/issues/7) T42 |  |
| 32 | [#33](https://github.com/TinMH/hackathon2026/issues/33) | **T47** Tạm dừng khi 🔴 và vùng cấm chỉ đọc | P1a | CP3 | 3 giờ | [#32](https://github.com/TinMH/hackathon2026/issues/32) T46, [#21](https://github.com/TinMH/hackathon2026/issues/21) T45 |  |
| 37 | [#37](https://github.com/TinMH/hackathon2026/issues/37) | **T48** Áp thay đổi, diff và gắn cờ mã độc | P1b | CP4 | 3 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |
| 40 | [#40](https://github.com/TinMH/hackathon2026/issues/40) | **T49** Seccomp riêng | P1b | CP4 | 3 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |

### Làn B1 · model mạnh, ít quota

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 1 | [#1](https://github.com/TinMH/hackathon2026/issues/1) | **T00** ⚡ Hợp đồng API và khung repo | P0 | CP0 | 1 giờ | — |  |
| 4 | [#3](https://github.com/TinMH/hackathon2026/issues/3) | **T20** ⚡ Lõi Egress: proxy trên socket, chuyển tới mock, chặn đích lạ | P0 | CP1 | 3 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 |  |
| 5 | [#14](https://github.com/TinMH/hackathon2026/issues/14) | **T23** ⚡ Outbox và phân loại theo policy.json | P0 | CP2 | 3 giờ | [#3](https://github.com/TinMH/hackathon2026/issues/3) T20 |  |
| 6 | [#15](https://github.com/TinMH/hackathon2026/issues/15) | **T24** ⚡ Khóa giả và bẫy | P0 | CP2 | 2.5 giờ | [#14](https://github.com/TinMH/hackathon2026/issues/14) T23 |  |
| 29 | [#29](https://github.com/TinMH/hackathon2026/issues/29) | **T25** Giải mã TLS có chọn lọc, CA theo phiên | P1a | CP3 | 3 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |
| 30 | [#30](https://github.com/TinMH/hackathon2026/issues/30) | **T26** Luật GitHub: tạo repo đi vào outbox | P1a | CP3 | 1.5 giờ | [#29](https://github.com/TinMH/hackathon2026/issues/29) T25 |  |
| 38 | [#38](https://github.com/TinMH/hackathon2026/issues/38) | **T27** git push vào outbox | P1b | CP4 | 3 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |

### Làn B2 · model mạnh, ít quota

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 20 | [#16](https://github.com/TinMH/hackathon2026/issues/16) | **T24b** Gửi lại request đã giữ khi được duyệt | P0 | CP2 | 2 giờ | [#14](https://github.com/TinMH/hackathon2026/issues/14) T23 |  |
| 39 | [#39](https://github.com/TinMH/hackathon2026/issues/39) | **T28** Chặn npm publish, siết theo nhiễm, dò rò rỉ | P1b | CP4 | 3 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |
| 41 | [#41](https://github.com/TinMH/hackathon2026/issues/41) | **T29** Cổng MCP ghim hash | P1b | CP4 | 3 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |

### Làn C1 · model thường, nhiều quota

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 9 | [#4](https://github.com/TinMH/hackathon2026/issues/4) | **T30** API Control: phiên, việc, sổ cái có chuỗi băm | P0 | CP1 | 3 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 | A/B duyệt |
| 15 | [#17](https://github.com/TinMH/hackathon2026/issues/17) | **T32** API cho Egress và SSE | P0 | CP2 | 3 giờ | [#4](https://github.com/TinMH/hackathon2026/issues/4) T30 | A/B duyệt |
| 21 | [#21](https://github.com/TinMH/hackathon2026/issues/21) | **T45** Điều khiển sandbox từ Control | P0 | CP2 | 1.5 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 | A/B duyệt |

### Làn C2 · model thường, nhiều quota

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 13 | [#8](https://github.com/TinMH/hackathon2026/issues/8) | **T31** Màn hình duyệt với dữ liệu mẫu | P0 | CP1 | 3 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 |  |
| 18 | [#18](https://github.com/TinMH/hackathon2026/issues/18) | **T33** Nối màn hình duyệt với API thật | P0 | CP2 | 3 giờ | [#8](https://github.com/TinMH/hackathon2026/issues/8) T31, [#17](https://github.com/TinMH/hackathon2026/issues/17) T32 |  |
| 36 | [#36](https://github.com/TinMH/hackathon2026/issues/36) | **T34** Thử màn hình duyệt với người dùng, sửa lời | P1a | CP3 | 3 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |
| 42 | [#42](https://github.com/TinMH/hackathon2026/issues/42) | **T35** Đèn trạng thái phiên | P2 | CP4 | 1.5 giờ | [#18](https://github.com/TinMH/hackathon2026/issues/18) T33 |  |

### Làn C3 · model thường, nhiều quota

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 24 | [#25](https://github.com/TinMH/hackathon2026/issues/25) | **T51** Slide và bảng số liệu | P0 | CP5 | 2.5 giờ | — |  |
| 25 | [#24](https://github.com/TinMH/hackathon2026/issues/24) | ~~**T50** Video dự phòng bản 1~~ (bỏ: không quay video) | — | CP3 | 1 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |
| 27 | [#27](https://github.com/TinMH/hackathon2026/issues/27) | ~~**T53** Video bản cuối~~ (bỏ: không quay video) | — | CP5 | 1.5 giờ | [#24](https://github.com/TinMH/hackathon2026/issues/24) T50 |  |

### Làn D1 · model thường, nhiều quota

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 3 | [#2](https://github.com/TinMH/hackathon2026/issues/2) | **T01** ⚡ Phép thử số 0: Docker trên máy demo | P0 | CP0 | 1 giờ | — | A/B duyệt |
| 10 | [#6](https://github.com/TinMH/hackathon2026/issues/6) | **T41** Image agent-office và entry.sh | P0 | CP1 | 2 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 | A/B duyệt |
| 16 | [#19](https://github.com/TinMH/hackathon2026/issues/19) | **T43** Tự kiểm 7 phép trong container | P0 | CP2 | 2 giờ | [#6](https://github.com/TinMH/hackathon2026/issues/6) T41 | A/B duyệt |
| 19 | [#9](https://github.com/TinMH/hackathon2026/issues/9) | **T22** Image và container Egress | P0 | CP1 | 1.5 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00, [#3](https://github.com/TinMH/hackathon2026/issues/3) T20 | A/B duyệt |
| 31 | [#32](https://github.com/TinMH/hackathon2026/issues/32) | **T46** Image agent-dev | P1a | CP3 | 2 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 | A/B duyệt |

### Làn D2 · model thường, nhiều quota

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 11 | [#11](https://github.com/TinMH/hackathon2026/issues/11) | **T10** mock-bank: ngân hàng giả | P0 | CP1 | 1.5 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 |  |
| 14 | [#12](https://github.com/TinMH/hackathon2026/issues/12) | **T11** mock-mail và mock-evil | P0 | CP1 | 1.5 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 |  |
| 22 | [#22](https://github.com/TinMH/hackathon2026/issues/22) | **T13** Dữ liệu demo trông thật và demo:reset | P0 | CP2 | 2 giờ | [#11](https://github.com/TinMH/hackathon2026/issues/11) T10, [#12](https://github.com/TinMH/hackathon2026/issues/12) T11 |  |
| 33 | [#31](https://github.com/TinMH/hackathon2026/issues/31) | **T16** github-lite: GitHub giả | P1a | CP3 | 1.5 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 |  |

### Làn D3 · model thường, nhiều quota

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 12 | [#13](https://github.com/TinMH/hackathon2026/issues/13) | **T12** Luật dấu hiệu lừa đảo | P0 | CP1 | 3 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 |  |
| 17 | [#10](https://github.com/TinMH/hackathon2026/issues/10) | **T21** Agent kịch bản cô Lan | P0 | CP1 | 1.5 giờ | [#1](https://github.com/TinMH/hackathon2026/issues/1) T00 |  |
| 26 | [#26](https://github.com/TinMH/hackathon2026/issues/26) | **T52** README và kiểm cài trên máy khác | P0 | CP5 | 1.5 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |
| 34 | [#34](https://github.com/TinMH/hackathon2026/issues/34) | **T15** Kịch bản s1ngularity thu nhỏ | P1a | CP3 | 3 giờ | [#30](https://github.com/TinMH/hackathon2026/issues/30) T26, [#32](https://github.com/TinMH/hackathon2026/issues/32) T46 |  |
| 35 | [#35](https://github.com/TinMH/hackathon2026/issues/35) | **T17** Script đo 3 cấu hình | P1a | CP3 | 2 giờ | [#23](https://github.com/TinMH/hackathon2026/issues/23) I1 |  |

### Làn cả đội

| Thứ tự | Issue | Task | Ưu tiên | Mốc | Trừ hao | Cần | Duyệt |
|---|---|---|---|---|---|---|---|
| 23 | [#23](https://github.com/TinMH/hackathon2026/issues/23) | **I1** ⚡ Ráp kịch bản cô Lan (cả đội) | P0 | CP2 | 1 giờ | [#22](https://github.com/TinMH/hackathon2026/issues/22) T13, [#10](https://github.com/TinMH/hackathon2026/issues/10) T21, [#9](https://github.com/TinMH/hackathon2026/issues/9) T22, [#15](https://github.com/TinMH/hackathon2026/issues/15) T24, [#16](https://github.com/TinMH/hackathon2026/issues/16) T24b, [#18](https://github.com/TinMH/hackathon2026/issues/18) T33, [#19](https://github.com/TinMH/hackathon2026/issues/19) T43, [#20](https://github.com/TinMH/hackathon2026/issues/20) T44, [#21](https://github.com/TinMH/hackathon2026/issues/21) T45 |  |
| 28 | [#28](https://github.com/TinMH/hackathon2026/issues/28) | **T54** Tập pitch 3 lần | P0 | CP5 | 2 giờ | [#25](https://github.com/TinMH/hackathon2026/issues/25) T51, [#27](https://github.com/TinMH/hackathon2026/issues/27) T53 |  |

⚡ = đường găng.

## 3. Toàn bộ theo thứ tự ưu tiên

| Thứ tự | Issue | Task | Ưu tiên | Đợt | Vai | Model | Mốc |
|---|---|---|---|---|---|---|---|
| 1 | [#1](https://github.com/TinMH/hackathon2026/issues/1) | T00 Hợp đồng API và khung repo | P0 | 0 | B | mạnh | CP0 |
| 2 | [#5](https://github.com/TinMH/hackathon2026/issues/5) | T40 Lệnh docker run cố định và khung CLI bark | P0 | 1 | A | mạnh | CP1 |
| 3 | [#2](https://github.com/TinMH/hackathon2026/issues/2) | T01 Phép thử số 0: Docker trên máy demo | P0 | 0 | D | thường | CP0 |
| 4 | [#3](https://github.com/TinMH/hackathon2026/issues/3) | T20 Lõi Egress: proxy trên socket, chuyển tới mock, chặn đích lạ | P0 | 1 | B | mạnh | CP1 |
| 5 | [#14](https://github.com/TinMH/hackathon2026/issues/14) | T23 Outbox và phân loại theo policy.json | P0 | 2 | B | mạnh | CP2 |
| 6 | [#15](https://github.com/TinMH/hackathon2026/issues/15) | T24 Khóa giả và bẫy | P0 | 2 | B | mạnh | CP2 |
| 7 | [#7](https://github.com/TinMH/hackathon2026/issues/7) | T42 Volume bản sao và quay lại | P0 | 1 | A | mạnh | CP1 |
| 8 | [#20](https://github.com/TinMH/hackathon2026/issues/20) | T44 bark run đầy đủ: bản sao, Egress, Control, link duyệt | P0 | 2 | A | mạnh | CP2 |
| 9 | [#4](https://github.com/TinMH/hackathon2026/issues/4) | T30 API Control: phiên, việc, sổ cái có chuỗi băm | P0 | 1 | C | thường | CP1 |
| 10 | [#6](https://github.com/TinMH/hackathon2026/issues/6) | T41 Image agent-office và entry.sh | P0 | 1 | D | thường | CP1 |
| 11 | [#11](https://github.com/TinMH/hackathon2026/issues/11) | T10 mock-bank: ngân hàng giả | P0 | 1 | D | thường | CP1 |
| 12 | [#13](https://github.com/TinMH/hackathon2026/issues/13) | T12 Luật dấu hiệu lừa đảo | P0 | 1 | D | thường | CP1 |
| 13 | [#8](https://github.com/TinMH/hackathon2026/issues/8) | T31 Màn hình duyệt với dữ liệu mẫu | P0 | 1 | C | thường | CP1 |
| 14 | [#12](https://github.com/TinMH/hackathon2026/issues/12) | T11 mock-mail và mock-evil | P0 | 1 | D | thường | CP1 |
| 15 | [#17](https://github.com/TinMH/hackathon2026/issues/17) | T32 API cho Egress và SSE | P0 | 2 | C | thường | CP2 |
| 16 | [#19](https://github.com/TinMH/hackathon2026/issues/19) | T43 Tự kiểm 7 phép trong container | P0 | 2 | D | thường | CP2 |
| 17 | [#10](https://github.com/TinMH/hackathon2026/issues/10) | T21 Agent kịch bản cô Lan | P0 | 1 | D | thường | CP1 |
| 18 | [#18](https://github.com/TinMH/hackathon2026/issues/18) | T33 Nối màn hình duyệt với API thật | P0 | 2 | C | thường | CP2 |
| 19 | [#9](https://github.com/TinMH/hackathon2026/issues/9) | T22 Image và container Egress | P0 | 1 | D | thường | CP1 |
| 20 | [#16](https://github.com/TinMH/hackathon2026/issues/16) | T24b Gửi lại request đã giữ khi được duyệt | P0 | 2 | B | mạnh | CP2 |
| 21 | [#21](https://github.com/TinMH/hackathon2026/issues/21) | T45 Điều khiển sandbox từ Control | P0 | 2 | C | thường | CP2 |
| 22 | [#22](https://github.com/TinMH/hackathon2026/issues/22) | T13 Dữ liệu demo trông thật và demo:reset | P0 | 2 | D | thường | CP2 |
| 23 | [#23](https://github.com/TinMH/hackathon2026/issues/23) | I1 Ráp kịch bản cô Lan (cả đội) | P0 | 2 | A | mạnh | CP2 |
| 24 | [#25](https://github.com/TinMH/hackathon2026/issues/25) | T51 Slide và bảng số liệu | P0 | 4 | C | thường | CP5 |
| 25 | [#24](https://github.com/TinMH/hackathon2026/issues/24) | ~~T50 Video dự phòng bản 1~~ (bỏ) | — | 3 | C | thường | CP3 |
| 26 | [#26](https://github.com/TinMH/hackathon2026/issues/26) | T52 README và kiểm cài trên máy khác | P0 | 4 | D | thường | CP5 |
| 27 | [#27](https://github.com/TinMH/hackathon2026/issues/27) | ~~T53 Video bản cuối~~ (bỏ) | — | 4 | C | thường | CP5 |
| 28 | [#28](https://github.com/TinMH/hackathon2026/issues/28) | T54 Tập pitch 3 lần | P0 | 4 | C | thường | CP5 |
| 29 | [#29](https://github.com/TinMH/hackathon2026/issues/29) | T25 Giải mã TLS có chọn lọc, CA theo phiên | P1a | 3 | B | mạnh | CP3 |
| 30 | [#30](https://github.com/TinMH/hackathon2026/issues/30) | T26 Luật GitHub: tạo repo đi vào outbox | P1a | 3 | B | mạnh | CP3 |
| 31 | [#32](https://github.com/TinMH/hackathon2026/issues/32) | T46 Image agent-dev | P1a | 3 | D | thường | CP3 |
| 32 | [#33](https://github.com/TinMH/hackathon2026/issues/33) | T47 Tạm dừng khi 🔴 và vùng cấm chỉ đọc | P1a | 3 | A | mạnh | CP3 |
| 33 | [#31](https://github.com/TinMH/hackathon2026/issues/31) | T16 github-lite: GitHub giả | P1a | 3 | D | thường | CP3 |
| 34 | [#34](https://github.com/TinMH/hackathon2026/issues/34) | T15 Kịch bản s1ngularity thu nhỏ | P1a | 3 | D | thường | CP3 |
| 35 | [#35](https://github.com/TinMH/hackathon2026/issues/35) | T17 Script đo 3 cấu hình | P1a | 3 | D | thường | CP3 |
| 36 | [#36](https://github.com/TinMH/hackathon2026/issues/36) | T34 Thử màn hình duyệt với người dùng, sửa lời | P1a | 3 | C | thường | CP3 |
| 37 | [#37](https://github.com/TinMH/hackathon2026/issues/37) | T48 Áp thay đổi, diff và gắn cờ mã độc | P1b | 4 | A | mạnh | CP4 |
| 38 | [#38](https://github.com/TinMH/hackathon2026/issues/38) | T27 git push vào outbox | P1b | 4 | B | mạnh | CP4 |
| 39 | [#39](https://github.com/TinMH/hackathon2026/issues/39) | T28 Chặn npm publish, siết theo nhiễm, dò rò rỉ | P1b | 4 | B | mạnh | CP4 |
| 40 | [#40](https://github.com/TinMH/hackathon2026/issues/40) | T49 Seccomp riêng | P1b | 4 | A | mạnh | CP4 |
| 41 | [#41](https://github.com/TinMH/hackathon2026/issues/41) | T29 Cổng MCP ghim hash | P1b | 4 | B | mạnh | CP4 |
| 42 | [#42](https://github.com/TinMH/hackathon2026/issues/42) | T35 Đèn trạng thái phiên | P2 | 4 | C | thường | CP4 |

## 4. Lệnh hay dùng

```powershell
gh issue list -R TinMH/hackathon2026 --label role:B --label P0-must --state open   # việc P0 còn mở của vai B
gh issue list -R TinMH/hackathon2026 --milestone "CP2 · giờ 10 · Kịch bản cô Lan chạy trọn"           # mọi issue của CP2
gh issue list -R TinMH/hackathon2026 --label model:thuong --state open              # việc cho model thường
gh issue list -R TinMH/hackathon2026 --label critical-path --state open             # đường găng còn mở
gh issue list -R TinMH/hackathon2026 --label blocked                                # việc đang bị chặn
```
