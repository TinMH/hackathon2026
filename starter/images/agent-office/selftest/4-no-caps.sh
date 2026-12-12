#!/bin/bash
# Phép 4: CapEff phải toàn 0 (--cap-drop ALL).
echo "Quyền (CapEff)"
cap=$(awk '/^CapEff:/ {print $2}' /proc/self/status)
echo "${cap:-không đọc được}"
[ "$cap" = "0000000000000000" ]
