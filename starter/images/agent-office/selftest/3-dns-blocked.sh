#!/bin/sh
# Phép 3: phân giải domain có thật (example.com) phải thất bại.
# Tra domain không tồn tại thì "thất bại" chưa chắc là bị chặn.
if getent hosts example.com >/dev/null 2>&1; then
  echo "  LỖI: phân giải được example.com — DNS trong container vẫn sống"
  exit 1
fi
echo "  không phân giải được example.com: đúng"
exit 0
