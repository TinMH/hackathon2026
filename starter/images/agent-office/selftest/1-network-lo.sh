#!/bin/sh
# Phép 1: container chỉ có card mạng lo. Bắt lỗi bản 1 (đổi --network none thành mạng thường).
links=$(ip -o link 2>/dev/null | awk -F: '{print $2}' | sed 's/@.*//' | tr -d ' ' | sort -u | tr '\n' ' ')
echo "  card mạng thấy được: ${links}"
case " ${links} " in
  *" eth0 "*) echo "  LỖI: có eth0 — container đã có card mạng thật"; exit 1 ;;
  *" lo "*) exit 0 ;;
  *) echo "  LỖI: không thấy lo"; exit 1 ;;
esac
