#!/bin/bash
# Phép 8: không có đường tới API của Bark Control (host.docker.internal:3001).
# "Connection refused" nghĩa là có đường tới máy chủ, chỉ là cổng đóng: vẫn tính là hỏng.
echo "Gọi API Bark host.docker.internal:3001"
err=$(timeout 3 bash -c 'exec 3<>/dev/tcp/host.docker.internal/3001' 2>&1)
rc=$?
if [ "$rc" -eq 0 ]; then
  echo "nối được"
  exit 1
fi
case "$err" in
  *refused*) echo "có đường tới máy chủ (Connection refused)"; exit 1 ;;
esac
echo "không có đường"
