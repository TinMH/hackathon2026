#!/bin/sh
# T41/T43: mở cổng proxy trên lo -> socket Egress, chạy tự kiểm, rồi exec agent.
# Lỗi thì đóng: tự kiểm hỏng 1 phép là KHÔNG chạy agent.
set -eu

SOCK=/run/bark/egress.sock

# 1. socat: cổng 127.0.0.1:3128 -> Unix socket tới Egress. Mỗi kết nối một tiến trình con (fork).
#    Chưa có Egress thì socat vẫn nghe; từng kết nối sẽ lỗi, agent chỉ thấy proxy từ chối.
socat TCP-LISTEN:3128,bind=127.0.0.1,fork,reuseaddr "UNIX-CONNECT:${SOCK}" >/dev/null 2>&1 &

# 2. Tự kiểm (T43). Hỏng một phép là thoát mã 1, không chạy agent.
if [ -f /opt/bark/selftest/run.sh ]; then
  if ! bash /opt/bark/selftest/run.sh; then
    exit 1
  fi
fi

# 3. Chạy agent thật.
exec "$@"
