# Deploy 1 container: build web, server phục vụ cả API + static. Dùng cho Render / Railway / Fly.
FROM node:24-slim
WORKDIR /app
COPY package*.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build
ENV PORT=3000
EXPOSE 3000
CMD ["npm", "start"]
