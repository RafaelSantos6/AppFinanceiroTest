import { defineConfig, loadEnv, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import {
  buildContentSecurityPolicy,
  buildFrontendSecurityHeaders,
} from "./src/lib/security-headers.ts";

function htmlCspMetaPlugin(apiOrigin?: string): Plugin {
  return {
    name: "bolsocerto-html-csp-meta",
    apply: "build",
    transformIndexHtml(html) {
      // Nota: frame-ancestors é aplicado via cabeçalho HTTP (server/preview/vercel.json),
      // pois a especificação W3C ignora frame-ancestors dentro de tags <meta>.
      const metaCsp = buildContentSecurityPolicy({
        mode: "production",
        apiOrigin,
        includeFrameAncestors: false,
      });

      return {
        html,
        tags: [
          {
            tag: "meta",
            attrs: {
              "http-equiv": "Content-Security-Policy",
              content: metaCsp,
            },
            injectTo: "head-prepend",
          },
        ],
      };
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(import.meta.dirname), "");
  const apiOrigin = env.VITE_API_URL;

  const devHeaders = buildFrontendSecurityHeaders({
    mode,
    apiOrigin,
  });

  const prodHeaders = buildFrontendSecurityHeaders({
    mode: "production",
    apiOrigin,
  });

  return {
    server: {
      // Vincula apenas ao loopback local por padrão (mitiga exposição de rede associada a CVE-2025-30208 / Path Traversal)
      host: "127.0.0.1",
      port: 8080,
      strictPort: true,
      cors: false,
      headers: devHeaders,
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
      headers: prodHeaders,
    },
    build: {
      // Desabilita sourcemaps em produção para evitar exposição da árvore e código-fonte originais
      sourcemap: mode === "development",
    },
    plugins: [react(), htmlCspMetaPlugin(apiOrigin)],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
  };
});
