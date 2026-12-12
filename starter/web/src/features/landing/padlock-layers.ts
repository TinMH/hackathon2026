export const layers = [
  { part: 'shackle', name: 'Móc cách ly mạng', detail: 'Container chạy không có đường ra mạng trực tiếp.', threshold: 14, side: 'right', y: 16 },
  { part: 'core', name: 'Lõi khóa giả', detail: 'Thông tin xác thực thật nằm ngoài agent.', threshold: 30, side: 'right', y: 73 },
  { part: 'leftLatch', name: 'Chốt Egress', detail: 'Yêu cầu ra ngoài được kiểm tra theo chính sách.', threshold: 46, side: 'left', y: 62 },
  { part: 'rightLatch', name: 'Hộp chờ Outbox', detail: 'Giữ yêu cầu cần người dùng phê duyệt.', threshold: 62, side: 'right', y: 44 },
  { part: 'frontPlate', name: 'Bản sao làm việc', detail: 'Thay đổi tệp nằm trên volume của phiên.', threshold: 78, side: 'left', y: 86 },
  { part: 'backChassis', name: 'Chứng chỉ CA GitHub', detail: 'Kiểm tra lưu lượng GitHub qua CA theo phiên.', threshold: 90, side: 'left', y: 31 },
] as const;
