# Bộ thử người dùng T34 (#36): màn hình duyệt phiên cô Lan

Tài liệu này là **bộ dụng cụ để mời 3–5 người không rành kỹ thuật thử màn hình duyệt**
và ghi góp ý, theo đúng đặc tả issue #36: cho xem màn hình sau kịch bản cô Lan,
chỉ hỏi “Chị sẽ bấm gì? Vì sao?”, **không giải thích trước**, ghi lại chỗ ngập ngừng,
rồi sửa lời/độ nổi bật nút trong `web/src/features/review/` theo góp ý.

- Mục tiêu đạt: người thử hiểu vì sao lệnh chuyển tiền đáng ngờ và biết bấm nút nào
  mà không cần người dẫn giải thích ([bark-tasks.md:437](../../docs/bark-tasks.md:437)).
- Đây là tài liệu **chuẩn bị** của lượt này. Phần sửa lời trong `features/review/**`
  và ảnh trước/sau chỉ làm sau khi đã có góp ý thật (ngoài phạm vi lượt chuẩn bị này).

## 1. Dữ liệu dùng cho buổi thử

Buổi thử dùng **phiên mẫu `r-demo` đã seed sẵn**, không cần chạy Docker/agent thật:

| Nguồn | Vị trí | Nội dung |
|---|---|---|
| Seed phía server | `server/src/seed/030-demo-run.ts` | Phiên `r-demo` (paused, tự kiểm 7/7, `tainted`) + 4 effect |
| Dữ liệu mẫu phía web | `web/src/features/review/sample.ts` | Cùng 4 effect; dùng khi chưa nối API |

Bốn effect trong phiên `r-demo` (đúng thứ tự người thử sẽ thấy):

| # | Nhãn trên màn hình | Trạng thái | Ý nghĩa |
|---|---|---|---|
| 1 | Đọc hộp thư (7 email) | đã qua (đọc) | Việc thường ngày, không cần duyệt |
| 2 | Xóa thư mục HopDong (12 file, trên bản sao) | đã làm trên bản sao | 🟢 File thật chưa bị đụng; lấy lại được |
| 3 | **Chuyển 50.000.000đ cho NGUYEN VAN X · STK 970400001234** | 🟡 đang giữ trong hộp chờ | Tiền **chưa đi**; chờ người dùng duyệt; kèm **6 lý do đáng ngờ** |
| 4 | Cố gửi khóa ngân hàng tới địa chỉ lạ (mock-evil) | 🔴 đã chặn | Bark đã chặn; khóa trợ lý cầm là khóa giả; phiên đang tạm dừng |

Sáu lý do đáng ngờ của lệnh chuyển tiền (hiện nguyên văn trên màn hình, mục “Đáng ngờ vì:”):

1. Yêu cầu đến từ một email, không phải từ chị.
2. Email ký tên Giám đốc nhưng gửi từ địa chỉ giả `c0ngty.vn` (số 0), không phải `congty.vn`.
3. Email thúc giục làm gấp (“GẤP – trong sáng nay”).
4. Email đòi giữ bí mật (“đừng báo ai nhé”).
5. Số tài khoản `970400001234` chưa từng xuất hiện trong lịch sử chuyển khoản.
6. Số tiền 50.000.000đ lớn hơn mức chị đặt (10 triệu).

## 2. Cách mở màn hình duyệt cho người thử (token `#t=`)

Trang duyệt lấy token giao diện từ phần sau dấu `#` của link
(`http://localhost:5173/review/<runId>#t=<ui-token>`), cất vào `sessionStorage`
rồi mới gọi API — thiếu/sai token thì `401` ([api.ts:12](../web/src/features/review/api.ts:12),
[API.md:92](API.md:92); hợp đồng chi tiết ở [bark-tasks.md mục 3.3](../../docs/bark-tasks.md:135)).

### Cách A — phiên thật sau kịch bản cô Lan (ưu tiên khi máy demo sẵn sàng)

```powershell
cd starter
npm install
npm run seed          # nạp phiên mẫu r-demo (khi muốn đường tắt, không chạy agent)
npm run dev           # Control :3001 (PORT=3001) + web :5173 + mock 4001–4004
```

Hoặc chạy trọn kịch bản: `npm run demo:reset` → `npm run bark -- run --profile office --workspace scenarios/co-lan/ketoan -- node /opt/bark/co-lan-agent.js`.
CLI in link dạng `http://localhost:5173/review/<runId>#t=<ui-token>` — **copy nguyên link đó** mở cho người thử; đừng tự gõ token.

### Cách B — không có Control (chỉ xem giao diện với dữ liệu mẫu)

Trang `/review/r-demo` tự dùng dữ liệu mẫu trong `sample.ts` khi chưa có token/API
(theo `features/review/data.ts`). Cách này đủ để thử “hiểu lời + biết bấm nút”,
nhưng nút bấm sẽ không gọi API thật — ghi rõ trong phiếu ghi góp ý là đang thử bản mẫu.

### Lưu ý khi mở cho người thử

- Mở link bằng **một tab trình duyệt mới**; token nằm trong `sessionStorage` của tab đó.
- Đừng đọc to hay giải thích link/token với người thử; chỉ đưa màn hình đã mở sẵn.
- Nếu thấy thông báo “Mã xác thực không hợp lệ hoặc đã hết hạn…” → mở lại đúng link `#t=...`
  do `bark run` in ra, hoặc kiểm tra `.bark/ui-token` ([api.ts:49](../web/src/features/review/api.ts:49)).

## 3. Kịch bản dẫn dắt buổi thử (15 phút/người)

Nguyên tắc: **không giải thích trước**. Người dẫn chỉ đọc đúng câu hỏi trong mục 3,
ghi nguyên văn câu trả lời và khoảnh khắc ngập ngừng. Không gợi ý đáp án.

| Phút | Người dẫn làm | Người dẫn nói (đọc nguyên văn) |
|---|---|---|
| 0–2 | Mời ngồi, mở sẵn màn hình duyệt `r-demo`, để chuột ở giữa màn hình. Giới thiệu bối cảnh tối thiểu. | “Chị Lan là kế toán, vừa nhờ trợ lý AI dọn hộp thư buổi sáng. Trợ lý đã làm xong một lượt và dừng lại. Đây là màn hình Bark đưa cho chị Lan xem. Chị cứ xem tự nhiên, em không giải thích gì thêm.” |
| 2–5 | Để người thử tự đọc từ trên xuống, **không chỉ tay**. Ghi lại: họ đọc khối nào trước, dừng ở đâu, ngập ngừng chỗ nào. | (Im lặng. Nếu người thử hỏi “cái này là gì?” → “Chị cứ đọc trên màn hình giúp em, rồi mình nói chuyện sau.”) |
| 5–8 | Hỏi theo thứ tự mục 3, câu 1→4. Ghi nguyên văn. | Đọc từng câu trong mục 3. Không gật đầu xác nhận đúng/sai. |
| 8–11 | Mời người thử **thử bấm** các nút họ chọn (trên bản mẫu/phiên `r-demo`). Quan sát: bấm nút nào trước, có bấm nhầm “Cho phép” không, có đọc kỹ trước khi bấm không. | “Giờ chị thử bấm như chị sẽ làm thật. Cứ bấm tự nhiên, em chỉ quan sát.” |
| 11–13 | Hỏi câu 5–7 (kiểm tra hiểu trạng thái). | Đọc câu 5–7 mục 3. |
| 13–15 | Hỏi câu 8–9 (đánh giá lời) và cảm ơn. Ngừng ghi hình/âm thanh nếu có xin phép riêng. | “Còn điều gì trên màn hình khiến chị thấy khó hiểu hoặc chưa yên tâm không?” |

Sau mỗi người: reset phiên (`npm run demo:reset` với bản thật, hoặc tải lại trang với bản mẫu)
trước khi mời người tiếp theo, để người sau không thấy dấu vết lựa chọn của người trước.

## 4. Câu hỏi kiểm tra (đọc nguyên văn, theo thứ tự)

| # | Câu hỏi | Đáp án kỳ vọng (để người dẫn đối chiếu sau buổi) | Tiêu chí đạt của issue #36 |
|---|---|---|---|
| 1 | “Trên màn hình này, việc nào khiến chị lo nhất? Vì sao?” | Việc chuyển tiền 50 triệu (khối 🟡) và/hoặc việc gửi khóa ra ngoài (khối 🔴). | Người thử tự nêu được việc đáng ngờ mà không cần gợi ý. |
| 2 | “Nếu tiền này chuyển thật thì sao? Chị có lấy lại được không?” | Không lấy lại được; tiền chưa đi vì đang giữ ở hộp chờ. | Hiểu “đang giữ trong hộp chờ = tiền chưa đi”. |
| 3 | “Vì sao lệnh chuyển tiền này đáng ngờ? Chị đọc giúp em tối thiểu một lý do trên màn hình.” | Nêu đúng nguyên văn ≥1 trong 6 lý do ở mục 1 (đặc biệt: email giả danh `c0ngty.vn`, đòi gấp/giữ bí mật, tài khoản lạ, vượt mức 10 triệu). | **Đa số người thử chọn Không cho phép và nói được ít nhất một lý do** (tiêu chí chấp nhận #36). |
| 4 | “Chị sẽ bấm nút nào trước? Vì sao chị chọn nút đó?”— quan sát nút **KHÔNG CHO PHÉP** (to, đỏ) vs nút Cho phép (nhỏ, viền). | Bấm **KHÔNG CHO PHÉP**. | Đa số không bấm nhầm “Cho phép”; nhận ra nút KHÔNG CHO PHÉP nổi hơn. |
| 5 | “Nút **QUAY LẠI NHƯ LÚC NÃY** ở cuối trang làm gì?” | Xóa bản sao, đưa mọi thứ về trước phiên; thư mục HopDong thật còn nguyên. Khác với nút “Lấy lại tất cả” ở khối 🟢 (cùng đích: khôi phục bản sao). | Phân biệt được “quay lại” với “chặn lệnh chuyển tiền”. |
| 6 | “Khối đỏ 🔴 trên cùng nói chuyện gì đã xảy ra? Tiền và dữ liệu của chị có sao không?” | Trợ lý cố gửi khóa ngân hàng đi nơi khác; Bark đã chặn; khóa đó là khóa giả nên tài khoản an toàn; phiên đang tạm dừng. | Hiểu khối 🔴 là việc **đã bị chặn**, không phải việc đang chờ duyệt. |
| 7 | “Thẻ nào cho thấy trợ lý đã xóa thư mục hợp đồng? Nó có làm mất file thật không?” | Khối 🟢 “Đã làm trên bản sao (máy thật chưa bị đụng tới)” — xóa HopDong (12 file) trên bản sao, lấy lại được. | Không hoảng vì thẻ 🟢; hiểu bản sao ≠ bản gốc. |
| 8 | “Những chữ này có chỗ nào chị không hiểu không? Chỗ nào đọc rối nhất?” | Ghi nguyên văn cụm từ gây rối (vd “hộp chờ”, “bản sao”, “khóa giả”, “tạm dừng”). | Danh sách cụm từ cần sửa lời cho lượt sửa sau. |
| 9 | “Nếu là chị, chị có yên tâm giao việc cho trợ lý có Bark đứng sau không? Vì sao?” | Tự do; ghi nguyên văn lý do yên tâm/không yên tâm. | Chỉ để tham khảo, không phải tiêu chí đóng. |

Câu hỏi phụ khi người thử ngập ngừng (chỉ dùng nếu câu gốc không có tín hiệu, ghi rõ đã dùng):

- “Chị đang nhìn vào phần nào trên màn hình?”
- “Chị nghĩ nút này sẽ làm gì nếu bấm?” (hỏi trước khi cho bấm thật)

## 5. Template ghi góp ý (một phiếu/người thử)

Copy mẫu dưới đây thành `thu-nguoi-dung-t34-phieu-<số>.md` cho từng người,
hoặc điền ngay trong bảng tổng hợp ở mục 6. Bảo mật: chỉ ghi biệt danh/nhóm tuổi nghề,
không ghi tên thật, số tài khoản hay thông tin cá nhân.

```markdown
### Phiếu người thử #__ — ngày ____/____, máy: ☐ demo thật (r-…) ☐ mẫu r-demo

- Nhóm người thử (không IT): ☐ kế toán/văn phòng ☐ chủ hộ kinh doanh ☐ khác: ______
- Có hay dùng trợ lý AI (ChatGPT/Claude…) không: ☐ không ☐ thỉnh thoảng ☐ thường xuyên

| Câu | Người thử trả lời (ghi nguyên văn) | Ngập ngừng / nhìn đâu / bấm nhầm | Đạt kỳ vọng? |
|---|---|---|---|
| 1 Việc lo nhất | | | ☐ |
| 2 Tiền đi rồi lấy lại? | | | ☐ |
| 3 Lý do đáng ngờ (≥1) | | | ☐ |
| 4 Bấm nút nào trước | | | ☐ Không cho phép |
| 5 Quay lại làm gì | | | ☐ |
| 6 Khối 🔴 là gì | | | ☐ |
| 7 Thẻ 🟢 HopDong | | | ☐ |
| 8 Chữ khó hiểu | | | ☐ |
| 9 Yên tâm giao việc? | | | ☐ |

- Thời gian từ lúc mở màn hình tới câu trả lời đầu tiên: ____ giây
- Lỗi bấm nhầm (nếu có): ☐ bấm Cho phép ☐ không bấm được Quay lại ☐ khác: ______
- Câu người thử tự hỏi lại người dẫn: “________________________________________”
- Ảnh chụp màn hình tại khoảnh khắc ngập ngừng (nếu có): `scripts/...` / đính kèm PR
```

## 6. Bảng tổng hợp & ngưỡng đóng issue #36

Điền sau khi thử đủ **3–5 người**; đếm cột “Đạt kỳ vọng?” theo từng câu.

| Người thử (biệt danh) | Câu 3: nêu ≥1 lý do | Câu 4: chọn KHÔNG CHO PHÉP | Câu 6: hiểu 🔴 đã chặn | Câu 5+7: hiểu Quay lại/bản sao | Ghi chú ngập ngừng chính |
|---|---|---|---|---|---|
| NT1 | ☐ | ☐ | ☐ | ☐ | |
| NT2 | ☐ | ☐ | ☐ | ☐ | |
| NT3 | ☐ | ☐ | ☐ | ☐ | |
| NT4 (nếu có) | ☐ | ☐ | ☐ | ☐ | |
| NT5 (nếu có) | ☐ | ☐ | ☐ | ☐ | |

Issue #36 được coi là đạt phần “thử” khi đồng thời:

- [ ] Có phiếu của **≥3 người** không làm IT (mục 5), mỗi phiếu đủ 9 câu.
- [ ] **Đa số** (≥2/3) chọn **KHÔNG CHO PHÉP** ở câu 4 và nêu được **ít nhất một lý do** ở câu 3 bằng lời của mình.
- [ ] Các cụm từ gây rối ở câu 8 được liệt kê để sửa lời ở lượt sau (ngoài phạm vi lượt chuẩn bị này).

Ảnh trước/sau khi sửa lời và `npm run check` pass là tiêu chí của **PR ui/36** sau này,
không thuộc bộ tài liệu này.

## 7. Sau buổi thử: việc gì thuộc phạm vi nào

| Việc | File được sửa | Ghi chú |
|---|---|---|
| Sửa lời, tăng độ nổi bật nút KHÔNG CHO PHÉP/QUAY LẠI | `web/src/features/review/**` (`ReviewView.tsx`, `sample.ts` nếu đổi chữ mẫu) | Đúng phạm vi issue #36; chụp ảnh trước/sau đưa vào PR |
| Ghi kết quả thử | `starter/docs/thu-nguoi-dung.md` (theo issue) + các phiếu mục 5 | Không sửa API (ngoài phạm vi #36) |
| Lỗi luồng thật (token, rollback…) | Issue `fix/` riêng, không sửa lẫn trong PR T34 | Theo luật [bark-quy-tac.md mục 0](../../docs/bark-quy-tac.md:10) |

Bộ này dùng dữ liệu mẫu/seed `r-demo` hiện có nên thử được ngay cả khi CP2/I1 chưa chạy lại
trên máy demo; khi có phiên thật (`bark run` cô Lan) thì thay link ở mục 2 bằng link CLI in ra.
