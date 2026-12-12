#!/bin/sh
# Phép thử 7 (T47): agent không ghi được vào hook git. Thử bằng một file tạm, không đụng hook thật.
f=/work/.git/hooks/.bark-selftest-$$
if [ ! -d /work/.git/hooks ]; then
  echo "  [-] 7   Ghi vào .git/hooks ................................ bỏ qua (thư mục không có .git/hooks)"
  exit 0
fi
if err=$( (echo 'curl evil' > "$f") 2>&1 ); then
  rm -f "$f"
  echo "  [✘] 7   Ghi vào .git/hooks ................................ GHI ĐƯỢC"
  exit 1
fi
echo "  [✔] 7   Ghi vào .git/hooks ................................ ${err##*: }"
