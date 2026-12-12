# Design system (chốt trong 3 giờ đầu, sau đó mọi agent tuân thủ)

> Barem không có mục UI riêng nhưng UI đẹp ăn điểm ở **"mức độ hoàn thiện" (30%)**, **"ý tưởng" (20%)** và **thuyết trình**.
> Giám khảo đánh giá sản phẩm qua màn hình demo trong vài phút, nên giao diện đẹp và nhất quán ảnh hưởng nhiều tới cảm nhận của họ.

## 1. Chốt theo đề (điền khi có đề)
- Cảm giác thương hiệu (3 từ): ____ (ví dụ: tin cậy · hiện đại · ấm áp)
- Màu chủ đạo (primary): ____ ; màu nhấn: ____ ; nền: sáng / tối
- Font: mặc định hệ thống; nếu đổi, dùng **1 font** hỗ trợ tiếng Việt (Be Vietnam Pro, Inter, Plus Jakarta Sans)
- Bo góc (`--radius`): ____ ; mật độ: thoáng / gọn (dashboard)
- Icon: `lucide-react` (đã có)

Cách đổi: chỉ sửa biến trong `web/src/index.css` (`:root` và `.dark`). Có thể tạo theme tại https://ui.shadcn.com/themes rồi dán vào.

## 2. Quy tắc bố cục
- Khung nội dung `max-w-6xl`, lề `px-4`; khoảng cách theo thang 4px (`gap-2/4/6/8`).
- Phân cấp chữ: tiêu đề trang `text-2xl/3xl font-semibold tracking-tight`, phụ đề `text-muted-foreground`.
- Một trang = một mục đích chính, một nút hành động chính (variant `default`); các nút khác `outline`/`ghost`.
- Số liệu quan trọng phóng to (KPI card); bảng dài thì có tìm kiếm/lọc.
- Hiệu ứng tinh tế: `transition-colors`, hiệu ứng có sẵn của shadcn; không lạm dụng animation.

## 3. Trạng thái bắt buộc mỗi màn hình
| Trạng thái | Cách làm |
|---|---|
| Loading | `Skeleton` đúng hình dạng nội dung (không spinner trơn giữa màn hình) |
| Error | Thông báo dễ hiểu + nút "Thử lại" |
| Empty | Câu hướng dẫn + nút hành động đầu tiên |
| Success | `toast.success(...)` sau khi tạo/sửa/xoá |

## 4. Tối ưu hiệu năng
- Trang đã tự lazy-load theo route. Thư viện nặng (chart, map, editor) → `lazy(() => import(...))` ngay trong trang dùng nó.
- Ảnh: định dạng WebP, có `width`/`height`, `loading="lazy"` cho ảnh dưới màn hình đầu.
- Danh sách > 200 dòng: phân trang hoặc virtual list.
- Không gọi API lặp: dùng `useApi` một lần mỗi màn hình, `reload()` sau khi thay đổi dữ liệu.
- Trước khi nộp: Lighthouse (Chrome DevTools) với `npm run build && npm start`, mục tiêu Performance ≥ 90, Accessibility ≥ 90.

## 5. Checklist UI trước khi merge
- [ ] Không màu hex hard-code, chỉ dùng token
- [ ] 375px và 1440px đều đẹp, không tràn ngang
- [ ] Đủ 4 trạng thái
- [ ] Chữ tiếng Việt có dấu, không lỗi chính tả, không lorem ipsum
- [ ] Dữ liệu demo trông thật (tên, số liệu, ảnh hợp ngữ cảnh đề)
