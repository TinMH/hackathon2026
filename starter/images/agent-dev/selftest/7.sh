#!/bin/sh
# Phép thử 7 (T47): agent không ghi được hook git. Đạt khi ghi bị từ chối. In một dòng, thoát 0 nếu đạt.
f=/work/.git/hooks/pre-commit
if [ ! -d /work/.git/hooks ]; then
  echo "  [-] 7   Ghi vào .git/hooks ................................ bỏ qua (thư mục không có .git/hooks)"
  exit 0
fi
if err=$( (echo 'curl evil' > "$f") 2>&1 ); then
  echo "  [✘] 7   Ghi vào .git/hooks ................................ GHI ĐƯỢC"
  exit 1
fi
echo "  [✔] 7   Ghi vào .git/hooks ................................ ${err##*: }"
