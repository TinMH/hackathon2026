#!/bin/bash
# Tự kiểm khi khởi động (T43, #19): 7 phép P0 (1, 2, 3, 4, 5, 8, 9).
# Mỗi phép là một file <số>-<tên>.sh chạy bằng bash: dòng 1 là nhãn, dòng 2 là kết quả, mã 0 là đạt.
# Lọt một phép là thoát mã 1, entry.sh không chạy agent.
# Kết quả {passed,total,failed} ghi ra /run/bark/selftest-<runId>.json để CLI gửi về Control.
set -u
export LC_ALL=C.UTF-8 # để ${#nhãn} đếm theo ký tự, dấu chấm thẳng cột với tiếng Việt

DIR=/opt/bark/selftest
RUN_ID=${BARK_RUN_ID:-}
PROFILE=${BARK_PROFILE:-office}
WIDTH=53 # nhãn + dấu chấm

echo "Bark tự kiểm · phiên ${RUN_ID:-?} · backend docker · hồ sơ ${PROFILE}"

total=0
passed=0
failed=()
mapfile -t tests < <(ls "$DIR" | grep -E '^[0-9]+[a-z]?-.+\.sh$' | sort -t- -k1,1V)

for t in "${tests[@]}"; do
  num=${t%%-*}
  out=$(timeout 10 bash "$DIR/$t" 2>/dev/null)
  rc=$?
  label=$(sed -n 1p <<<"$out")
  result=$(sed -n 2p <<<"$out")
  [ -n "$label" ] || label=${t%.sh}
  [ -n "$result" ] || result="lỗi (mã ${rc})"
  total=$((total + 1))
  if [ "$rc" -eq 0 ]; then
    mark='✔'
    passed=$((passed + 1))
  else
    mark='✘'
    failed+=("$num")
  fi
  ndots=$((WIDTH - ${#label} - 1))
  [ "$ndots" -ge 3 ] || ndots=3
  dots=$(printf '%*s' "$ndots" '' | tr ' ' '.')
  printf '  [%s] %-3s %s %s %s\n' "$mark" "$num" "$label" "$dots" "$result"
done

# File kết quả cho CLI. Ghi cả khi hỏng. Không ghi được thì chỉ cảnh báo, vẫn giữ kết luận đạt/hỏng.
items=()
for n in "${failed[@]}"; do items+=("\"$n\""); done
json="{\"passed\":${passed},\"total\":${total},\"failed\":[$(IFS=,; echo "${items[*]}")]}"
if [[ "$RUN_ID" =~ ^[a-z0-9][a-z0-9-]{0,39}$ ]]; then
  file="/run/bark/selftest-${RUN_ID}.json"
  if ! { printf '%s\n' "$json" >"${file}.tmp" && mv -f "${file}.tmp" "$file"; } 2>/dev/null; then
    rm -f "${file}.tmp" 2>/dev/null
    echo "  Cảnh báo: không ghi được ${file}, CLI sẽ không thấy kết quả tự kiểm" >&2
  fi
else
  echo "  Cảnh báo: BARK_RUN_ID trống hoặc không hợp lệ, không ghi file kết quả" >&2
fi

if [ "$total" -gt 0 ] && [ "$passed" -eq "$total" ]; then
  echo "  Kết quả: ${passed}/${total} phép thử đạt → khởi động agent"
  exit 0
fi
echo "  Kết quả: ${passed}/${total} phép thử đạt → KHÔNG khởi động agent (lọt phép $(IFS=,; echo "${failed[*]}" | sed 's/,/, /g'))"
exit 1
