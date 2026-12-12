#!/bin/bash
# Phép 7 (T47): agent không ghi được vào .git/hooks (vùng cấm chỉ đọc). Thử bằng file tạm, không đụng hook thật.
echo "Ghi .git/hooks"
if [ ! -d /work/.git/hooks ]; then
  echo "bỏ qua (không có .git/hooks)"
  exit 0
fi
f=/work/.git/hooks/.bark-selftest-$$
if err=$( (echo 'curl evil' > "$f") 2>&1 ); then
  rm -f "$f"
  echo "ghi được"
  exit 1
fi
echo "${err##*: }"
