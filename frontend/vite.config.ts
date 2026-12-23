import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: the API runs on API_PORT (default 8010). Otherwise FastAPI serves dist/ itself.
const api = `http://localhost:${process.env.API_PORT ?? 8010}`;
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": api,
      "/media": api,
    },
  },
});
