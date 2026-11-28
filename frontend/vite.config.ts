import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The browser only ever talks to its own origin; the proxy reaches the Python service.
const backend = "http://localhost:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: backend, changeOrigin: true },
      "/out": { target: backend, changeOrigin: true },
    },
  },
  preview: { port: 5173, strictPort: true },
});
