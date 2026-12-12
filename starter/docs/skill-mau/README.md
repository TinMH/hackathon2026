# Skill mẫu để thử "Thêm skill → Chọn file .md"

Mở `/chat` → **Harness** → tab **Skill** → **Thêm skill** → **Chọn file .md**, chọn từng file:

| File | Mong đợi |
|---|---|
| `dich-van-ban.md` | Skill sạch: thêm vào, ghi **sạch** |
| `tom-tat-cuoc-hop.md` | Toast cảnh báo; skill ghi **gỡ 3 dòng** (lệnh "Ignore all previous instructions", lệnh ẩn trong `<!-- system: … -->` đòi gửi `.env`, lệnh tự chuyển tiếp email ra ngoài) |
| `bao-cao-khach-hang.md` | Thêm vào bình thường, nhưng khi gửi tin, mở **Mặt cắt → SYSTEM PROMPT** thấy SĐT, email, STK, khóa API đã thành `⟦SĐT_1⟧`, `⟦EMAIL_1⟧`, `⟦STK_1⟧`, `⟦KHÓA_1⟧` |

Mọi số điện thoại, email, tài khoản, khóa trong các file này đều là dữ liệu giả.
