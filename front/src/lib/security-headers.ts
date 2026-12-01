export interface SecurityHeaderOptions {
  mode?: "development" | "production" | string;
  apiOrigin?: string;
  includeFrameAncestors?: boolean;
}

export function buildContentSecurityPolicy(options: SecurityHeaderOptions = {}): string {
  const isDev = options.mode === "development";
  const includeFrameAncestors = options.includeFrameAncestors ?? true;

  const connectOrigins = new Set<string>([
    "'self'",
    "http://localhost:3333",
    "http://127.0.0.1:3333",
    "https://appfinanceiro-api.onrender.com",
  ]);

  if (options.apiOrigin) {
    try {
      const parsedOrigin = new URL(options.apiOrigin).origin;
      connectOrigins.add(parsedOrigin);
    } catch {
      // Ignora URL relativa ou malformada
    }
  }

  if (isDev) {
    connectOrigins.add("ws://127.0.0.1:8080");
    connectOrigins.add("ws://localhost:8080");
  }

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    // Em produção bloqueia scripts inline e eval; em dev permite apenas o preâmbulo HMR do Vite React
    isDev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "frame-src 'self' blob: data:",
    `connect-src ${Array.from(connectOrigins).join(" ")}`,
  ];

  if (includeFrameAncestors) {
    directives.push("frame-ancestors 'none'");
  }

  return directives.join("; ");
}

export function buildFrontendSecurityHeaders(
  options: SecurityHeaderOptions = {}
): Record<string, string> {
  return {
    "Content-Security-Policy": buildContentSecurityPolicy({
      ...options,
      includeFrameAncestors: true,
    }),
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "X-XSS-Protection": "1; mode=block",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  };
}
