/// <reference types="node" />
// @ts-check
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

import react from '@vitejs/plugin-react';
import UnoCSS from 'unocss/vite';
import { defineConfig } from 'vite';

import { conventionalRoutesPlugin } from './vite-plugins/conventional-routes.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));

const removeCrossOrigin = () => ({
  name: 'remove-crossorigin-attribute',
  apply: 'build' as const,
  transformIndexHtml(html: string) {
    return html.replace(/\s*crossorigin\b/g, '').replace(/\s*type="module"/g, ' defer');
  },
});

export default defineConfig({
  base: './',
  plugins: [react(), UnoCSS(), conventionalRoutesPlugin(), removeCrossOrigin()],
  server: {
    proxy: {
      // 前端 /api 请求转发到 NestJS server（common-web-http-client 契约）
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  // 共享包产物为 CJS，显式纳入预构建以便开发环境按 ESM 消费其运行时常量
  optimizeDeps: {
    include: ['@personal-profile/shared'],
  },
  build: {
    rollupOptions: {
      output: {
        format: 'iife',
      },
    },
  },
  define: {
    'import.meta': '{}',
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
});
