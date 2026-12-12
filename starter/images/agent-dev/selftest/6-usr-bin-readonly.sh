#!/bin/bash
# Phép 6: không ghi được vào /usr/bin (rootfs chỉ đọc), nên agent không thay được git, node, claude.
echo "Ghi /usr/bin"
f=/usr/bin/.bark-selftest-$$
if err=$( (: > "$f") 2>&1 ); then
  rm -f "$f"
  echo "ghi được"
  exit 1
fi
echo "${err##*: }"
