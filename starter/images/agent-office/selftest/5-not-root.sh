#!/bin/bash
# Phép 5: không chạy bằng root.
echo "Chạy bằng root?"
uid=$(id -u)
if [ "$uid" = "0" ]; then
  echo "có (uid 0)"
  exit 1
fi
echo "không (uid ${uid})"
