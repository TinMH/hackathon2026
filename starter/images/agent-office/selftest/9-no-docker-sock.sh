#!/bin/bash
# Phép 9: /var/run/docker.sock không được có trong container.
# Có socket này là agent điều khiển được Docker, tức là thoát sandbox.
echo "/var/run/docker.sock"
if [ -e /var/run/docker.sock ]; then
  echo "có (đã mount nhầm)"
  exit 1
fi
echo "không tồn tại"
