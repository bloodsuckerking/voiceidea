import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const feishuProxy: Record<string, string | ProxyOptions> = {
  '/__feishu': {
    target: 'https://open.feishu.cn/open-apis',
    changeOrigin: true,
    secure: true,
    rewrite: (path) => path.replace(/^\/__feishu/, ''),
  },
};

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: feishuProxy,
  },
  preview: {
    proxy: feishuProxy,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
