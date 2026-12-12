import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig(({ mode }) => {
  // Đọc ../.env để mỗi worktree/agent chạy cổng riêng (PORT, WEB_PORT) không đụng nhau.
  const env = loadEnv(mode, path.resolve(import.meta.dirname, '..'), '');
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    server: {
      port: Number(env.WEB_PORT ?? 5173),
      host: true, // cho máy khác trong mạng LAN xem demo
      proxy: { '/api': `http://localhost:${env.PORT ?? 3000}` },
    },
  };
});
