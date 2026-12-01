import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  authMiddleware,
  AuthenticatedRequest,
  getJwtSecret,
  rejectSensitiveUrlParamsMiddleware,
  SESSION_COOKIE_NAME,
} from "../src/middlewares/auth";
import { Response, Request } from "express";
import jwt from "jsonwebtoken";

const mockRes = () => {
  const res: Partial<Response> = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res as Response;
};

describe("Auth Middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return 401 if no header", () => {
    const req = { headers: {} } as unknown as AuthenticatedRequest;
    const res = mockRes();
    const next = vi.fn();

    authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: "Token de autenticação não fornecido." });
    expect(next).not.toHaveBeenCalled();
  });

  it("should return 401 for invalid token", () => {
    const req = { headers: { authorization: "Bearer badtoken" } } as unknown as AuthenticatedRequest;
    const res = mockRes();
    const next = vi.fn();

    vi.spyOn(jwt, "verify").mockImplementation(() => { throw new Error("Invalid"); });

    authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ message: "Sessão expirada ou token inválido." });
  });

  it("should call next for valid token", () => {
    const req = { headers: { authorization: "Bearer goodtoken" } } as unknown as AuthenticatedRequest;
    const res = mockRes();
    const next = vi.fn();

    vi.spyOn(jwt, "verify").mockReturnValue({ userId: "u1" } as any);

    authMiddleware(req, res, next);

    expect(req.userId).toBe("u1");
    expect(next).toHaveBeenCalled();
  });

  it("should authenticate using HttpOnly session cookie when Authorization header is absent", () => {
    const req = {
      headers: { cookie: `${SESSION_COOKIE_NAME}=cookie-jwt-token; theme=dark` },
    } as unknown as AuthenticatedRequest;
    const res = mockRes();
    const next = vi.fn();

    vi.spyOn(jwt, "verify").mockReturnValue({ userId: "cookie-user-1" } as any);

    authMiddleware(req, res, next);

    expect(req.userId).toBe("cookie-user-1");
    expect(next).toHaveBeenCalled();
  });

  it("should reject requests passing token or credentials in URL query parameters (400)", () => {
    const req = {
      query: { token: "leaked-jwt-in-url" },
      originalUrl: "/api/transactions?token=leaked-jwt-in-url",
      headers: { authorization: "Bearer goodtoken" },
    } as unknown as AuthenticatedRequest;
    const res = mockRes();
    const next = vi.fn();

    authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      message: "Credenciais ou tokens não são permitidos em parâmetros de URL.",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("rejectSensitiveUrlParamsMiddleware should block password/jwt in URL on any route", () => {
    const req = {
      query: { password: "secret" },
      originalUrl: "/api/auth/login?password=secret",
    } as unknown as Request;
    const res = mockRes();
    const next = vi.fn();

    rejectSensitiveUrlParamsMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(next).not.toHaveBeenCalled();
  });

  it("should reject known compromised or example JWT_SECRET in non-test environments", () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.JWT_SECRET;
    try {
      process.env.NODE_ENV = "production";
      process.env.JWT_SECRET = "FeijaoComFarinha";
      expect(() => getJwtSecret()).toThrow(/comprometido/i);
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.JWT_SECRET = prevSecret;
    }
  });
});
