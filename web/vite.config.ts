import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // The .test.mjs files in src/body3d are the F13-to-3D lane's node scripts (run with `node`), not vitest suites.
  test: {
    exclude: [...configDefaults.exclude, 'src/**/*.test.mjs'],
  },
  // One copy of three, or a second import path builds a second renderer that cannot share scenes.
  resolve: {
    dedupe: ['three'],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // The API lives in server/server.mjs on 8787; proxying keeps the browser same-origin in dev.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
    // The 3D heart is read straight from prototype/heart.json, so the frozen reference stays the one copy.
    fs: {
      allow: ['..'],
    },
  },
})
