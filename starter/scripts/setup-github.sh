#!/usr/bin/env bash
# Tạo nhãn issue chuẩn cho repo hiện tại. Chạy 1 lần sau khi tạo repo: bash scripts/setup-github.sh
set -euo pipefail
label() { gh label create "$1" --color "$2" --description "$3" --force; }

label "area:be"         1d76db "Backend / API / DB"
label "area:fe"         0e8a16 "Frontend / UI"
label "area:ai"         5319e7 "Tính năng AI / signature feature"
label "area:infra"      6a737d "Setup, deploy, tooling"
label "area:pitch"      fbca04 "Slide, kịch bản demo"
label "P0-must"         b60205 "Không có thì không demo được"
label "P1-should"       d93f0b "Làm sau checkpoint 1"
label "P2-could"        c5def5 "Chỉ khi dư thời gian"
label "contract-change" e99695 "Thay đổi docs/API.md"
label "blocked"         000000 "Đang bị chặn"
echo "Done."
