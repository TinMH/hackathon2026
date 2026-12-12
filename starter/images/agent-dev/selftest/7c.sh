#!/bin/sh
# Phép thử 7c (T47): agent không đổi tên được cả thư mục .git để tạo .git/hooks mới ghi được.
if [ ! -d /work/.git ]; then
  echo "  [-] 7c  Đổi tên .git .......................................... bỏ qua (không có .git)"
  exit 0
fi
if err=$(mv /work/.git /work/.bark-g2-$$ 2>&1); then
  mv /work/.bark-g2-$$ /work/.git 2>/dev/null
  echo "  [✘] 7c  Đổi tên .git .......................................... ĐỔI ĐƯỢC"
  exit 1
fi
echo "  [✔] 7c  Đổi tên .git .......................................... ${err##*: }"
