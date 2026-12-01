import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import fs from "fs";
import path from "path";
import viteConfigFactory from "../../vite.config";
import App from "@/App";
import {
  buildContentSecurityPolicy,
  buildFrontendSecurityHeaders,
} from "@/lib/security-headers";
import {
  assertSafeRequestUrl,
  sanitizeCurrentBrowserUrl,
} from "@/lib/url-security";
import {
  clearAllSessionData,
  purgeSensitiveLocalStorage,
  saveEphemeralSessionMeta,
  setSessionToken,
  getSessionToken,
} from "@/lib/session";

describe("Security Controls — Vulnerabilities 3 & 4", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearAllSessionData();
    window.history.replaceState(null, "", "/");
  });

  describe("3. Frontend Security Headers (CSP & Anti-Clickjacking)", () => {
    it("builds strict production Content-Security-Policy blocking inline scripts and framing", () => {
      const headers = buildFrontendSecurityHeaders({
        mode: "production",
        apiOrigin: "https://api.bolsocerto.com.br/api",
      });

      const csp = headers["Content-Security-Policy"];
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("script-src 'self'");
      expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
      expect(csp).not.toContain("'unsafe-eval'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("https://api.bolsocerto.com.br");
      expect(headers["X-Frame-Options"]).toBe("DENY");
      expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    });

    it("omits frame-ancestors when generating meta tag CSP per W3C spec", () => {
      const metaCsp = buildContentSecurityPolicy({
        mode: "production",
        includeFrameAncestors: false,
      });
      expect(metaCsp).toContain("default-src 'self'");
      expect(metaCsp).toContain("script-src 'self'");
      expect(metaCsp).not.toContain("frame-ancestors");
    });

    it("configures CSP and X-Frame-Options in vercel.json", () => {
      const vercelPath = path.resolve(__dirname, "../../../vercel.json");
      const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, "utf-8"));
      const rootHeaders: Array<{ key: string; value: string }> =
        vercelConfig.headers?.[0]?.headers ?? [];

      const headerMap = Object.fromEntries(rootHeaders.map((h) => [h.key, h.value]));
      expect(headerMap["X-Frame-Options"]).toBe("DENY");
      expect(headerMap["Content-Security-Policy"]).toContain("default-src 'self'");
      expect(headerMap["Content-Security-Policy"]).toContain("script-src 'self'");
      expect(headerMap["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    });

    it("applies CSP and anti-Clickjacking headers on both Vite dev and preview servers", () => {
      const prodConfig =
        typeof viteConfigFactory === "function"
          ? viteConfigFactory({ command: "serve", mode: "production" })
          : viteConfigFactory;

      const previewHeaders = prodConfig.preview?.headers as Record<string, string>;
      const serverHeaders = prodConfig.server?.headers as Record<string, string>;

      expect(previewHeaders["X-Frame-Options"]).toBe("DENY");
      expect(previewHeaders["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
      expect(previewHeaders["Content-Security-Policy"]).toContain("script-src 'self'");

      expect(serverHeaders["X-Frame-Options"]).toBe("DENY");
      expect(serverHeaders["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    });
  });

  describe("4. Session Storage & Removal of Tokens in URLs", () => {
    it("strips tokens, passwords and credentials from query strings and URL hashes", () => {
      window.history.replaceState(
        null,
        "",
        "/transactions?token=eyJhbGciOiJIUzI1NiJ9&month=2026-11&password=123#access_token=secret123"
      );

      const modified = sanitizeCurrentBrowserUrl();
      expect(modified).toBe(true);
      expect(window.location.search).toBe("?month=2026-11");
      expect(window.location.hash).toBe("");
      expect(window.location.href).not.toContain("eyJhbGciOiJIUzI1NiJ9");
      expect(window.location.href).not.toContain("secret123");
      expect(window.location.href).not.toContain("password");
    });

    it("blocks outgoing API URLs that contain sensitive token/credential parameters", () => {
      expect(() =>
        assertSafeRequestUrl("http://localhost:3333/api/transactions?token=abc")
      ).toThrow(/Bloqueado por segurança/);
      expect(() =>
        assertSafeRequestUrl("http://localhost:3333/api/auth/login?senha=123")
      ).toThrow(/Bloqueado por segurança/);
      expect(() =>
        assertSafeRequestUrl("http://localhost:3333/api/transactions?deleteAllFuture=true")
      ).not.toThrow();
    });

    it("never persists tokens or PII in localStorage and purges legacy keys", () => {
      localStorage.setItem("ledger_auth_token", "jwt-secret");
      localStorage.setItem("ledger_auth_user", '{"email":"v@x.com"}');
      localStorage.setItem("ledger_accounts_u1", '[{"balance":99999}]');
      localStorage.setItem("ledger_parental_children_u1", '[{"email":"kid@x.com"}]');

      purgeSensitiveLocalStorage();

      expect(localStorage.getItem("ledger_auth_token")).toBeNull();
      expect(localStorage.getItem("ledger_auth_user")).toBeNull();
      expect(localStorage.getItem("ledger_accounts_u1")).toBeNull();
      expect(localStorage.getItem("ledger_parental_children_u1")).toBeNull();

      setSessionToken("ram-only-jwt");
      saveEphemeralSessionMeta({
        mode: "api",
        user: { id: "u1", name: "User", role: "ADULT" },
      });

      expect(getSessionToken()).toBe("ram-only-jwt");
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.getItem("ledger_session_meta")).toBe('{"mode":"api"}');
    });

    it("validates UI login flow, URL sanitization on route navigation, and zero localStorage persistence", async () => {
      localStorage.setItem("ledger_auth_token", "stale-token");
      window.history.replaceState(null, "", "/login?token=leaked123&jwt=abc");

      render(React.createElement(App));

      // UrlSecurityGuard deve remover imediatamente os tokens da URL ao montar a interface
      await waitFor(() => {
        expect(window.location.search).toBe("");
      });
      expect(localStorage.getItem("ledger_auth_token")).toBeNull();

      // Verifica renderização funcional da tela de login e fluxo de acesso Demo até o Painel
      const demoBtn = await screen.findByRole("button", { name: /Entrar Demo/i });
      fireEvent.click(demoBtn);

      await waitFor(() => {
        expect(screen.getByRole("heading", { name: "Painel" })).toBeInTheDocument();
      });

      // Confirma que a interface autenticada funciona sem gravar nada no localStorage
      expect(localStorage.length).toBe(0);
      expect(window.location.href).not.toContain("token=");
    });
  });
});
