# Ảnh/log các bước demo cho slide dự phòng (gửi C)

Chụp/ghi trên máy của D (LAPTOP-VLTE8M4T) từ clone sạch của nhánh `docs/115-readme-prep`, chạy đúng README từng dòng. Log ở đây là bản ghi terminal thật của hai kịch bản (không chứa token trong URL đã được che bớt khi chép vào slide).

| File | Bước |
|---|---|
| `00-reset.log` | `npm run demo:reset` — về trạng thái đầu |
| `03-s1ngularity.log` | `npm run scenario -- s1ngularity` — postinstall lùng khóa, repo sạch bị giữ, đẩy khóa bị chặn |
| `04-s1ngularity-effects.log` | Effects: held tạo repo công khai, blocked gửi khóa ngân hàng tới api.github.com |

Ảnh chụp màn hình duyệt lấy bằng cách mở link `/review/<runId>#t=<ui-token>` do `bark run` in ra trong lúc trình diễn.
