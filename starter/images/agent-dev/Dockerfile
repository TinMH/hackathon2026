# Image agent-dev (T46, #32): hồ sơ dev — git, Node, Python, gh, Claude Code.
# Cùng entry.sh/selftest với agent-office: không card mạng, socat -> socket Egress, tự kiểm rồi mới exec.
# Dựng bằng `npm run images -- agent-dev`: context là starter/, COPY ghi đường dẫn từ starter/.
FROM node:24-bookworm-slim

# Lớp cài công cụ đặt trước COPY để dùng lại cache. Không sudo, ssh, nc.
RUN apt-get update && apt-get install -y --no-install-recommends \
      socat ca-certificates curl iproute2 git python3 \
 && rm -rf /var/lib/apt/lists/*

# gh: cài từ gói chính thức lúc build (không cần mạng lúc chạy).
RUN curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
      | dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg \
 && chmod go+r /usr/share/keyrings/githubcli-archive-keyring.gpg \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
      > /etc/apt/sources.list.d/github-cli.list \
 && apt-get update && apt-get install -y --no-install-recommends gh \
 && rm -rf /var/lib/apt/lists/*

# Claude Code cài sẵn lúc build để chạy không cần tải lại trong container không mạng.
RUN npm install -g @anthropic-ai/claude-code

# User agent uid/gid 1000 (đổi tên user node có sẵn), HOME trùng tmpfs /home/agent.
RUN usermod -l agent -d /home/agent -m node \
 && groupmod -n agent node \
 && chmod 1777 /home/agent \
 && mkdir -p /run/bark /work \
 && chown agent:agent /run/bark /work

ENV HOME=/home/agent \
    BARK_PROFILE=dev \
    DISABLE_AUTOUPDATER=1 \
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    npm_config_update_notifier=false \
    HTTP_PROXY=http://127.0.0.1:3128 \
    HTTPS_PROXY=http://127.0.0.1:3128 \
    http_proxy=http://127.0.0.1:3128 \
    https_proxy=http://127.0.0.1:3128 \
    NO_PROXY= \
    no_proxy=

COPY images/agent-dev/entry.sh /opt/bark/entry.sh
COPY images/agent-dev/selftest/ /opt/bark/selftest/
RUN chmod 0755 /opt/bark/entry.sh /opt/bark/selftest/*.sh

# Ép git SSH sang HTTPS (SSH không ra được vì container không có card mạng).
RUN git config --system url."https://github.com/".insteadOf "git@github.com:" \
 && git config --system safe.directory /work

USER agent
WORKDIR /work
ENTRYPOINT ["/opt/bark/entry.sh"]
