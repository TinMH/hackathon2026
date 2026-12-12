#!/bin/sh
# T41/T43: mở cổng proxy trên lo -> socket Egress, chạy tự kiểm, rồi exec agent.
# Lỗi thì đóng: tự kiểm hỏng 1 phép là KHÔNG chạy agent.
set -eu

SOCK="${BARK_EGRESS_SOCKET:-/run/bark/egress.sock}"
PROXY_PORT="${BARK_PROXY_PORT:-3128}"

# socat: cổng TCP trên lo -> Unix socket tới Egress.
# stdout/stderr của socat đi background; agent giết socat thì chỉ tự mất mạng.
socat "TCP-LISTEN:${PROXY_PORT},bind=127.0.0.1,fork" "UNIX-CONNECT:${SOCK}" >/dev/null 2>&1 &

# Tự kiểm bên trong container (T43 viết các phép trong selftest/).
if [ -x /opt/bark/selftest/run.sh ]; then
  /opt/bark/selftest/run.sh
fi

# Chạy agent thật.
exec "$@"
