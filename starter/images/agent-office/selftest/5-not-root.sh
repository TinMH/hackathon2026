#!/bin/sh
# Phép 5: không chạy bằng root.
uid=$(id -u)
echo "  uid: ${uid}"
if [ "$uid" = "0" ]; then
  echo "  LỖI: đang chạy bằng root"
  exit 1
fi
exit 0
