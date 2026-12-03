import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 開發時前端（Vite）把 API 與圖片轉給本機 wrangler dev（預設 8787）
// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    fs: { allow: ['..'] },
    proxy: {
      '/api': 'http://localhost:8787',
      '/images': 'http://localhost:8787',
    },
  },
})
