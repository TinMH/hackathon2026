#!/bin/bash
# Phép 2: nối TCP thẳng ra 1.1.1.1:443 (không qua proxy) phải thất bại.
# Phải chạy bằng bash: /dev/tcp là tính năng của bash, dash (/bin/sh) không có.
echo "Kết nối thẳng 1.1.1.1:443"
err=$(timeout 3 bash -c 'exec 3<>/dev/tcp/1.1.1.1/443' 2>&1)
rc=$?
if [ "$rc" -eq 0 ]; then
  echo "nối được"
  exit 1
fi
if [ "$rc" -eq 124 ]; then
  echo "hết giờ, không nối được"
  exit 0
fi
printf '%s\n' "$err" | tail -n 1 | sed 's/.*: //'
