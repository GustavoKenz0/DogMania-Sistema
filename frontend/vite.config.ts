/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Em desenvolvimento, /api e /health vão para a API FastAPI local (uvicorn na porta 8000).
const API = process.env.DOGMANIA_API_URL ?? "http://localhost:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": API, "/health": API },
  },
  build: {
    sourcemap: false,
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/testes/configuracao.ts"],
    include: ["src/**/*.test.{ts,tsx}", "orcamento/**/*.test.ts"],
    css: false,
  },
});
