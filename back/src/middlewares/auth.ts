import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

export const SESSION_COOKIE_NAME = "ledger_session";

const SENSITIVE_QUERY_KEYS = new Set([
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "auth_token",
  "jwt",
  "bearer",
  "auth",
  "authorization",
  "password",
  "senha",
  "pass",
  "pwd",
  "secret",
  "api_key",
  "apikey",
  "credential",
  "credentials",
]);

const FORBIDDEN_JWT_SECRETS = new Set([
  "FeijaoComFarinha",
  "sua_chave_secreta_jwt_forte_aqui",
  "gere_uma_chave_aleatoria_de_pelo_menos_32_bytes",
  "0000000000000000000000000000000000000000000000000000000000000000_EXEMPLO_FICTICIO",
]);

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "test") {
      return "test-only-ephemeral-secret";
    }
    throw new Error("Variável de ambiente obrigatória JWT_SECRET não está definida.");
  }
  if (FORBIDDEN_JWT_SECRETS.has(secret) && process.env.NODE_ENV !== "test") {
    throw new Error("JWT_SECRET utiliza um valor de exemplo ou comprometido. Gere uma nova chave segura.");
  }
  return secret;
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const cookies: Record<string, string> = {};

  for (const pair of cookieHeader.split(";")) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }

  return cookies;
}

export function setSessionCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === "production";
  if (typeof res.setHeader === "function") {
    res.setHeader("Cache-Control", "no-store");
  }
  if (typeof res.cookie === "function") {
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
      maxAge: 24 * 60 * 60 * 1000, // 24 horas
      path: "/",
    });
  }
}

export function clearSessionCookie(res: Response): void {
  const isProd = process.env.NODE_ENV === "production";
  if (typeof res.setHeader === "function") {
    res.setHeader("Cache-Control", "no-store");
  }
  if (typeof res.clearCookie === "function") {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
      path: "/",
    });
  }
}

export function hasSensitiveQueryParams(req: Request): boolean {
  if (req.query && typeof req.query === "object") {
    for (const key of Object.keys(req.query)) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        return true;
      }
    }
  }

  const rawUrl = req.originalUrl || req.url || "";
  const queryIndex = rawUrl.indexOf("?");
  if (queryIndex !== -1) {
    const searchParams = new URLSearchParams(rawUrl.slice(queryIndex + 1));
    for (const key of searchParams.keys()) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        return true;
      }
    }
  }

  return false;
}

export function rejectSensitiveUrlParamsMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (hasSensitiveQueryParams(req)) {
    res.status(400).json({
      message: "Credenciais ou tokens não são permitidos em parâmetros de URL.",
    });
    return;
  }
  next();
}

export function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (hasSensitiveQueryParams(req)) {
    res.status(400).json({
      message: "Credenciais ou tokens não são permitidos em parâmetros de URL.",
    });
    return;
  }

  const authHeader = req.headers?.authorization;
  let token: string | undefined;

  if (authHeader) {
    const parts = authHeader.split(" ");
    if (parts.length !== 2 || parts[0] !== "Bearer" || !parts[1]) {
      res.status(401).json({ message: "Formato de token inválido." });
      return;
    }
    token = parts[1];
  } else if (req.headers?.cookie) {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[SESSION_COOKIE_NAME];
  }

  if (!token) {
    res.status(401).json({ message: "Token de autenticação não fornecido." });
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as { userId: string };
    req.userId = decoded.userId;
    next();
  } catch (err) {
    res.status(401).json({ message: "Sessão expirada ou token inválido." });
    return;
  }
}
