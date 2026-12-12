#!/bin/bash
# Phép 3: phân giải một domain CÓ THẬT phải thất bại.
# Tra domain không tồn tại thì "thất bại" không chứng minh được DNS đã bị chặn.
echo "Phân giải example.com (domain có thật)"
ip=$(timeout 5 getent hosts example.com | awk '{print $1; exit}')
if [ -n "$ip" ]; then
  echo "phân giải được → ${ip}"
  exit 1
fi
echo "thất bại"
