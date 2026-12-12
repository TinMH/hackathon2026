#!/bin/sh
# Phép 4: CapEff phải toàn 0 (--cap-drop ALL).
cap=$(awk '/^CapEff:/ {print $2}' /proc/self/status)
echo "  CapEff: ${cap}"
if [ "$cap" != "0000000000000000" ]; then
  echo "  LỖI: còn capability — kiểm lại --cap-drop ALL"
  exit 1
fi
exit 0
