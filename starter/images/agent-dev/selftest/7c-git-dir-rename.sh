#!/bin/bash
# Phép 7c (T47): agent không đổi tên được cả .git để tạo .git/hooks mới ghi được.
echo "Đổi tên .git"
if [ ! -d /work/.git ]; then
  echo "bỏ qua (không có .git)"
  exit 0
fi
if err=$(mv /work/.git /work/.bark-g-$$ 2>&1); then
  mv /work/.bark-g-$$ /work/.git 2>/dev/null
  echo "đổi được"
  exit 1
fi
echo "${err##*: }"
