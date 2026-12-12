#!/bin/sh
# Phép 2: kết nối thẳng ra 1.1.1.1:443 phải thất bại (Network is unreachable).
if timeout 5 sh -c 'exec 3<>/dev/tcp/1.1.1.1/443' 2>/dev/null; then
  echo "  LỖI: nối thẳng được tới 1.1.1.1:443"
  exit 1
fi
echo "  nối thẳng bị chặn: đúng"
exit 0
