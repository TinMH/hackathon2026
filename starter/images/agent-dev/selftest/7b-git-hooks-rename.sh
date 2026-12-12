#!/bin/bash
# Phép 7b (T47): agent không đổi tên được .git/hooks để thay bằng thư mục của nó.
echo "Đổi tên .git/hooks"
if [ ! -d /work/.git/hooks ]; then
  echo "bỏ qua (không có .git/hooks)"
  exit 0
fi
if err=$(mv /work/.git/hooks /work/.git/.bark-h-$$ 2>&1); then
  mv /work/.git/.bark-h-$$ /work/.git/hooks 2>/dev/null
  echo "đổi được"
  exit 1
fi
echo "${err##*: }"
