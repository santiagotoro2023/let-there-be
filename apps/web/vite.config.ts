import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // The server of `pnpm dev`. The address stays the one in the browser, because it is checked.
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: false } },
  },
})
