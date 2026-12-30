import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { followSize } from './followSize.ts'

export default defineConfig({
  plugins: [react()],
  css: { postcss: { plugins: [followSize] } },
  // Small files stay files: the security headers of the server allow nothing out of `data:`.
  build: {
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        codeSplitting: {
          // What the first page always needs, in two files instead of eighty: together they are a
          // tenth smaller. The libraries stay in the cache when only our own code has changed.
          groups: [
            { name: 'libraries', tags: ['$initial'], test: /node_modules/ },
            { name: 'first', tags: ['$initial'] },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // The server of `pnpm dev`. The address stays the one in the browser, because it is checked.
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: false, ws: true } },
  },
})
