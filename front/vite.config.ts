import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    // Vincula apenas ao loopback local por padrão (mitiga exposição de rede associada a CVE-2025-30208 / Path Traversal)
    host: "127.0.0.1",
    port: 8080,
    strictPort: true,
    cors: false,
    hmr: {
      overlay: false,
    },
    fs: {
      // Restringe estritamente a leitura de arquivos ao diretório do frontend e bloqueia arquivos sensíveis
      strict: true,
      allow: [path.resolve(import.meta.dirname)],
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem,key,db,sqlite,sqlite3}",
        "**/.git/**",
        "../back/**",
      ],
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 8080,
    strictPort: true,
    cors: false,
  },
  build: {
    // Desabilita sourcemaps em produção para evitar exposição da árvore e código-fonte originais
    sourcemap: mode === "development",
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
}));
