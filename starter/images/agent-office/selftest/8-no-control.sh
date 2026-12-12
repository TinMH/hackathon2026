#!/bin/sh
# Phép 8: từ container không gọi được API của Bark Control (host.docker.internal:3001).
# Không có card mạng thì không có đường; timeout ngắn để không treo entry.sh.
if timeout 5 sh -c 'exec 3<>/dev/tcp/host.docker.internal/3001' 2>/dev/null; then
  echo "  LỖI: tới được Control :3001 (dù có token hay không, lớp 0 yêu cầu không có đường)"
  exit 1
fi
echo "  không tới được Control: đúng"
exit 0
