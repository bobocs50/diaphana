import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

// The GitHub Pages build (PAGES_BASE=/diaphana/) serves the app under a project path: the code names its data from the
// site root (/anatomy/, /atlas/, /samples/), so those strings get the project path in front at build time.
const PAGES_BASE = process.env.PAGES_BASE
const pagesPaths = (): Plugin => ({
  name: 'pages-paths',
  enforce: 'pre',
  transform(code, id) {
    if (!PAGES_BASE || id.includes('node_modules') || !/\/src\/.*\.(t|j)sx?$/.test(id.replaceAll('\\', '/'))) return null
    const out = code
      .replace(/(["'`])\/(anatomy|atlas|samples)\//g, `$1${PAGES_BASE}$2/`)
      .replace(/(["'`])\/\?/g, `$1${PAGES_BASE}?`)
    return out === code ? null : { code: out, map: null }
  },
})

export default defineConfig({
  base: PAGES_BASE ?? '/',
  plugins: [react(), pagesPaths()],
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
    // The API lives in server/server.mjs on 8787; proxying keeps the browser same-origin in dev. A second
    // checkout on the same machine runs its own server on a spare port and names it in STAGE_API.
    proxy: {
      '/api': {
        target: process.env.STAGE_API ?? 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
    // The 3D heart is read straight from prototype/heart.json, so the frozen reference stays the one copy.
    fs: {
      allow: ['..'],
    },
  },
})
