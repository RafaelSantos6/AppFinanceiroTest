import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { clearAllSessionData, getSessionToken, saveEphemeralSessionMeta } from "@/lib/session";
import React from "react";

global.fetch = vi.fn();

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

describe("AuthContext", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    clearAllSessionData();
  });

  it("should purge legacy localStorage tokens on startup and never trust them", async () => {
    localStorage.setItem("ledger_auth_token", "legacy-token");
    localStorage.setItem("ledger_auth_user", JSON.stringify({ id: "1", name: "Test" }));
    localStorage.setItem("ledger_transactions_1", JSON.stringify([{ id: "tx1" }]));

    const { result } = renderHook(() => useAuth(), { wrapper });

    expect(result.current.token).toBeNull();
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.isLoading).toBe(false);
    expect(localStorage.getItem("ledger_auth_token")).toBeNull();
    expect(localStorage.getItem("ledger_auth_user")).toBeNull();
    expect(localStorage.getItem("ledger_transactions_1")).toBeNull();
  });

  it("should restore API session via /auth/me HttpOnly cookie without storing JWT in Web Storage", async () => {
    saveEphemeralSessionMeta({ mode: "api" });
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ user: { id: "u1", name: "Cookie User", email: "cookie@test.com" } }),
    });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.name).toBe("Cookie User");
    expect(localStorage.getItem("ledger_auth_token")).toBeNull();
    expect(sessionStorage.getItem("ledger_auth_token")).toBeNull();
  });

  it("should handle corrupted sessionStorage metadata gracefully", () => {
    sessionStorage.setItem("ledger_session_meta", "invalid-json");

    const { result } = renderHook(() => useAuth(), { wrapper });

    expect(result.current.token).toBeNull();
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem("ledger_session_meta")).toBeNull();
  });

  it("should throw error if useAuth is used outside provider", () => {
    // Suppress console.error for expected throw
    const origError = console.error;
    console.error = vi.fn();
    expect(() => renderHook(() => useAuth())).toThrow("useAuth deve ser utilizado dentro de um AuthProvider");
    console.error = origError;
  });

  describe("login", () => {
    it("should login successfully via API and keep token only in memory", async () => {
      const mockData = { token: "new-token", user: { id: "2", name: "API User", email: "api@test.com" } };
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => mockData,
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        await result.current.login("test@test.com", "pass");
      });

      expect(result.current.token).toBe("new-token");
      expect(getSessionToken()).toBe("new-token");
      expect(result.current.user?.name).toBe("API User");
      expect(result.current.isAuthenticated).toBe(true);
      // Garante que nenhum dado sensível foi salvo no localStorage
      expect(localStorage.getItem("ledger_auth_token")).toBeNull();
      expect(localStorage.getItem("ledger_auth_user")).toBeNull();
      expect(sessionStorage.getItem("ledger_session_meta")).not.toContain("new-token");
      expect(sessionStorage.getItem("ledger_session_meta")).not.toContain("api@test.com");
    });

    it("should handle API failure", async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        json: async () => ({ message: "Wrong password" }),
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      await expect(result.current.login("test@test.com", "pass")).rejects.toThrow("Wrong password");
    });

    it("should fallback to mock login on network error", async () => {
      (global.fetch as any).mockRejectedValueOnce(new Error("Failed to fetch"));

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        await result.current.login("test@test.com", "pass");
      });

      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.token).toMatch(/^mock-jwt-token-/);
      expect(result.current.user?.email).toBe("test@test.com");
      expect(localStorage.length).toBe(0);
    });
  });

  describe("register", () => {
    it("should register successfully via API", async () => {
      const mockData = { token: "reg-token", user: { id: "3", name: "Reg User" } };
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => mockData,
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        await result.current.register("Reg User", "test@test.com", "pass");
      });

      expect(result.current.token).toBe("reg-token");
      expect(localStorage.length).toBe(0);
    });

    it("should handle API register failure", async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        json: async () => ({}),
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      await expect(result.current.register("N", "e", "p")).rejects.toThrow("Erro ao criar conta.");
    });

    it("should fallback to mock register on network error", async () => {
      (global.fetch as any).mockRejectedValueOnce(new Error("Failed to fetch"));

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        await result.current.register("Local User", "local@test.com", "pass");
      });

      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.user?.name).toBe("Local User");
      expect(localStorage.length).toBe(0);
    });
  });

  describe("logout & loginDemo", () => {
    it("should login with demo user and clear memory/cookies on logout", async () => {
      (global.fetch as any).mockResolvedValue({ ok: true, json: async () => ({}) });
      const { result } = renderHook(() => useAuth(), { wrapper });

      act(() => {
        result.current.loginDemo();
      });

      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.user?.email).toBe("rafael@exemplo.com");
      expect(getSessionToken()).toBe("demo-jwt-token-bolsocerto");
      expect(localStorage.getItem("ledger_auth_token")).toBeNull();

      act(() => {
        result.current.logout();
      });

      expect(result.current.isAuthenticated).toBe(false);
      expect(result.current.token).toBeNull();
      expect(getSessionToken()).toBeNull();
      expect(sessionStorage.getItem("ledger_session_meta")).toBeNull();
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/auth/logout"),
        expect.objectContaining({ method: "POST", credentials: "include" })
      );
    });
  });
});

