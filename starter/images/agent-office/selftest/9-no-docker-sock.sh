#!/bin/sh
# Phép 9: /var/run/docker.sock không được mount vào container.
# Có socket này là agent điều khiển được Docker = thoát sandbox.
if [ -S /var/run/docker.sock ]; then
  echo "  LỖI: thấy docker.sock — đã mount nhầm!"
  exit 1
fi
echo "  không có docker.sock: đúng"
exit 0
