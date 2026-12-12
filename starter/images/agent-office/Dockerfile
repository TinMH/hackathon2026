# Image agent-office (T41, #6): hồ sơ văn phòng, ít công cụ nhất.
# Nối mạng qua Unix socket tới Egress: socat 127.0.0.1:3128 -> /run/bark/egress.sock.
# Dựng bằng `npm run images -- agent-office`: context là thư mục starter/, nên mọi COPY ghi đường dẫn từ starter/.
FROM node:24-bookworm-slim

# Lớp cài công cụ đặt trước các lớp COPY để dùng lại cache. Không cài sudo, ssh, nc, git, python3.
RUN apt-get update && apt-get install -y --no-install-recommends \
      socat ca-certificates curl iproute2 \
 && rm -rf /var/lib/apt/lists/*

# User agent uid/gid 1000 (đổi tên user node có sẵn), HOME trùng tmpfs /home/agent mà CLI mount.
# /home/agent để 1777: `--tmpfs /home/agent` lấy mode của thư mục trong image nhưng chủ là root,
# để 755 thì agent không ghi được vào HOME (đã thử: Permission denied).
# /run/bark thuộc agent: volume socket còn rỗng thì Docker chép quyền này vào, agent ghi được file kết quả tự kiểm.
RUN usermod -l agent -d /home/agent -m node \
 && groupmod -n agent node \
 && chmod 1777 /home/agent \
 && mkdir -p /run/bark /work \
 && chown agent:agent /run/bark /work

ENV HOME=/home/agent \
    HTTP_PROXY=http://127.0.0.1:3128 \
    HTTPS_PROXY=http://127.0.0.1:3128 \
    http_proxy=http://127.0.0.1:3128 \
    https_proxy=http://127.0.0.1:3128 \
    NO_PROXY= \
    no_proxy=

COPY images/agent-office/entry.sh /opt/bark/entry.sh
COPY images/agent-office/selftest/ /opt/bark/selftest/
RUN chmod 0755 /opt/bark/entry.sh /opt/bark/selftest/*.sh

# Agent của kịch bản cô Lan (T60) có thể chưa có: mượn thư mục scenarios/ (luôn có, giữ bằng .gitkeep)
# qua bind mount lúc build, có file thì chép, không có thì bỏ qua. Không thêm lớp nào chứa cả scenarios/.
RUN --mount=type=bind,source=scenarios,target=/mnt/scenarios \
    if [ -f /mnt/scenarios/co-lan/agent.mjs ]; then \
      install -m 0644 /mnt/scenarios/co-lan/agent.mjs /opt/bark/co-lan-agent.js; \
    else \
      echo "scenarios/co-lan/agent.mjs chưa có, bỏ qua"; \
    fi

USER agent
WORKDIR /work
ENTRYPOINT ["/opt/bark/entry.sh"]
