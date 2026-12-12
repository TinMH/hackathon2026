# Image Egress (T22, #9): lối ra duy nhất của agent. Proxy HTTP nghe Unix socket /run/bark/egress.sock
# trong volume <prefix>-<runId>-sock mà container agent (--network none) cùng mount.
# Egress dùng node:http nghe thẳng socket nên không cần socat.
# Dựng bằng `npm run images -- egress`: context là thư mục starter/, mọi COPY ghi đường dẫn từ starter/.

# --- Cài phụ thuộc runtime của egress và shared (tsx, zod), không kéo theo web, server ---
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY egress/package.json egress/
COPY server/package.json server/
COPY web/package.json web/
COPY mocks/package.json mocks/
COPY cli/package.json cli/
RUN npm ci --omit=dev --no-audit --no-fund -w egress -w shared

# --- Runtime ---
FROM node:24-bookworm-slim
WORKDIR /app

# User egress uid 10001, khác agent (1000): agent không đụng được tiến trình hay file của Egress.
# /run/bark 1777: `bark run` bật Egress TRƯỚC agent nên volume -sock còn rỗng lấy quyền từ image này;
# agent (1000) phải ghi được selftest-<id>.json, còn bit sticky giữ cho agent không xóa được egress.sock.
# /var/lib/bark: outbox và effects.log, CLI mount tmpfs đè lên (sống cùng container).
RUN groupadd -g 10001 egress && useradd -u 10001 -g egress -M -d /nonexistent -s /usr/sbin/nologin egress \
 && mkdir -p /run/bark /var/lib/bark \
 && chmod 1777 /run/bark \
 && chown egress:egress /var/lib/bark

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY shared/package.json shared/
COPY shared/src shared/src
COPY egress/package.json egress/
COPY egress/src egress/src
COPY policy.json ./policy.json

ENV NODE_ENV=production \
    POLICY_FILE=/app/policy.json \
    OUTBOX_DIR=/var/lib/bark/outbox \
    EFFECTS_LOG=/var/lib/bark/effects.log \
    SECRETS_FILE=/run/secrets/bark-secrets.json

USER egress
ENTRYPOINT ["node", "--import", "tsx", "egress/src/main.ts"]
