#!/bin/sh
# Tự kiểm khi khởi động (T43, #19): 7 phép P0 (1, 2, 3, 4, 5, 8, 9).
# Lọt một phép là không chạy agent. Kế hoạch mở rộng lên 11 phép ở P1b.
set -u

TOTAL=0
PASSED=0
FAILED=""

for f in /opt/bark/selftest/[0-9]*.sh; do
  [ -f "$f" ] || continue
  TOTAL=$((TOTAL + 1))
  name=$(basename "$f" .sh)
  if sh "$f"; then
    PASSED=$((PASSED + 1))
    echo "  [OK] ${name}"
  else
    echo "  [FAIL] ${name}"
    FAILED="${FAILED} ${name}"
  fi
done

echo "Bark tự kiểm: ${PASSED}/${TOTAL} phép đạt"
if [ "$PASSED" -ne "$TOTAL" ]; then
  echo "Bark từ chối chạy agent. Phép hỏng:${FAILED}" >&2
  exit 1
fi
exit 0
