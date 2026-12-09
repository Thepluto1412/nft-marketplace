import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Worker giải bài toán chống máy chỉ được nạp khi người dùng đăng nhập. Khai báo trước để
  // Vite dev gói sẵn thư viện băm, tránh tự tải lại trang (mất dữ liệu form) ở lần dùng đầu tiên.
  optimizeDeps: {
    include: ['@noble/hashes/sha256'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: false,
      },
      '/og/': {
        target: 'http://localhost:4000',
        changeOrigin: false,
      },
      '/sitemap.xml': {
        target: 'http://localhost:4000',
        changeOrigin: false,
      },
      '/robots.txt': {
        target: 'http://localhost:4000',
        changeOrigin: false,
      },
    },
  },
  build: {
    // Không nhúng phông chữ thành data: URL (CSP font-src 'self' sẽ chặn)
    assetsInlineLimit: (filePath: string) => (/\.(woff2?|ttf|otf)$/i.test(filePath) ? false : undefined),
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/ethers')) {
            return 'ethers'
          }
        },
      },
    },
  },
})
