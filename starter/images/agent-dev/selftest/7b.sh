#!/bin/sh
# Phép thử 7b (T47): agent không đổi tên được thư mục hook để thay bằng thư mục của nó.
if [ ! -d /work/.git/hooks ]; then
  echo "  [-] 7b  Đổi tên .git/hooks ................................ bỏ qua (thư mục không có .git/hooks)"
  exit 0
fi
if err=$(mv /work/.git/hooks /work/.git/h2 2>&1); then
  mv /work/.git/h2 /work/.git/hooks 2>/dev/null
  echo "  [✘] 7b  Đổi tên .git/hooks ................................ ĐỔI ĐƯỢC"
  exit 1
fi
echo "  [✔] 7b  Đổi tên .git/hooks ................................ ${err##*: }"
