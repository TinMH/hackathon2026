# Image agent-office (T41, #6): hồ sơ văn phòng, ít công cụ nhất.
# Nối mạng qua Unix socket tới Egress: socat 127.0.0.1:3128 -> /run/bark/egress.sock.
FROM node:24-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      git socat ca-certificates python3 iproute2 \
 && rm -rf /var/lib/apt/lists/*

RUN usermod -l agent node; mkdir -p /home/agent; chown agent /home/agent

COPY selftest/ /opt/bark/selftest/
COPY entry.sh /opt/bark/entry.sh
RUN chmod +x /opt/bark/entry.sh /opt/bark/selftest/*.sh

# Ép git SSH sang HTTPS (SSH không ra được vì container không có card mạng).
RUN git config --system url."https://github.com/".insteadOf "git@github.com:"

USER agent
WORKDIR /work
ENTRYPOINT ["/opt/bark/entry.sh"]
