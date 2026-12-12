#!/bin/bash
# Phép 1: chỉ có card mạng lo. Có bất kỳ card nào khác (eth0, card của --network host, macvlan...) là hỏng.
# Quy ước chung của các phép: dòng 1 là nhãn, dòng 2 là kết quả, mã thoát 0 là đạt.
echo "Card mạng: chỉ có lo"
links=$(ip -o link show 2>/dev/null | awk -F': ' '{print $2}' | sed 's/@.*//')
others=$(printf '%s\n' "$links" | grep -vx 'lo' | grep -v '^$' | tr '\n' ' ' | sed 's/ $//')
if [ -n "$others" ]; then
  echo "có thêm: ${others}"
  exit 1
fi
if ! printf '%s\n' "$links" | grep -qx 'lo'; then
  echo "không đọc được danh sách card"
  exit 1
fi
echo "đúng"
