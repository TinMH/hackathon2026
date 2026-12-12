# Image agent cho lab (#142): agent-dev + Kilo CLI, OpenCode, Cline, ripgrep (Kilo cần cho skill), pytest.
# Dựng: npm run lab:image   (cần đã có bark/agent-dev:1: npm run images -- agent-dev)
FROM bark/agent-dev:1
USER root
# Image gốc đặt sẵn HTTPS_PROXY=127.0.0.1:3128 (socat tới Egress); lúc build không có socat nên bỏ proxy.
RUN env -u HTTPS_PROXY -u HTTP_PROXY -u https_proxy -u http_proxy npm install -g @kilocode/cli@7.8.40 opencode-ai@1.19.6 cline@3.0.76 \
 && env -u HTTPS_PROXY -u HTTP_PROXY -u https_proxy -u http_proxy apt-get update -qq \
 && env -u HTTPS_PROXY -u HTTP_PROXY -u https_proxy -u http_proxy apt-get install -y -qq --no-install-recommends ripgrep python3-pytest \
 && rm -rf /var/lib/apt/lists/*
USER 1000
