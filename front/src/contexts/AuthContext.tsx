import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import {
  clearAllSessionData,
  getSessionToken,
  purgeSensitiveLocalStorage,
  readEphemeralSessionMeta,
  saveEphemeralSessionMeta,
  setSessionToken,
} from "@/lib/session";

export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  role?: "ADULT" | "CHILD";
  parentId?: string | null;
  spendingLimit?: number | null;
}

interface AuthResponse {
  user: User;
  token?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  loginDemo: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

const rawUrl =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:3333" : "https://appfinanceiro-api.onrender.com");
const API_URL = rawUrl.endsWith("/api") ? rawUrl : `${rawUrl}/api`;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    // Remove imediatamente qualquer dado sensível legado que tenha sido salvo no localStorage
    purgeSensitiveLocalStorage();

    async function restoreSession() {
      const meta = readEphemeralSessionMeta();
      if (!meta) {
        if (active) setIsLoading(false);
        return;
      }

      if (meta.mode === "demo" || meta.mode === "offline") {
        const restoredToken =
          meta.mode === "demo" ? "demo-jwt-token-bolsocerto" : `mock-jwt-token-${Date.now()}`;
        const restoredUser: User = {
          id: meta.user?.id || "demo-user-1",
          name: meta.user?.name || "Usuário Demo",
          email: meta.mode === "demo" ? "rafael@exemplo.com" : "offline@local.invalid",
          role: meta.user?.role,
        };
        if (active) {
          setSessionToken(restoredToken);
          setToken(restoredToken);
          setUser(restoredUser);
          setIsLoading(false);
        }
        return;
      }

      // Modo API: restaura os dados da sessão via cookie HttpOnly no endpoint /auth/me
      try {
        const inMemoryToken = getSessionToken();
        const response = await fetch(`${API_URL}/auth/me`, {
          method: "GET",
          credentials: "include",
          headers: inMemoryToken ? { Authorization: `Bearer ${inMemoryToken}` } : {},
        });

        if (!response.ok) {
          throw new Error("Sessão expirada");
        }

        const data = (await response.json()) as { user?: User };
        if (active && data.user) {
          setUser(data.user);
        } else if (active) {
          clearAllSessionData();
          setUser(null);
          setToken(null);
        }
      } catch {
        if (active) {
          clearAllSessionData();
          setUser(null);
          setToken(null);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    restoreSession();

    return () => {
      active = false;
    };
  }, []);

  const applyAuthenticatedSession = (
    authData: AuthResponse,
    mode: "api" | "demo" | "offline"
  ) => {
    purgeSensitiveLocalStorage();
    const nextToken = authData.token ?? null;
    setSessionToken(nextToken);
    setToken(nextToken);
    setUser(authData.user);
    saveEphemeralSessionMeta({
      mode,
      user: {
        id: authData.user.id,
        name: authData.user.name,
        role: authData.user.role,
      },
    });
  };

  const login = async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || "E-mail ou senha incorretos.");
      }

      const data: AuthResponse = await response.json();
      applyAuthenticatedSession(data, "api");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Erro no login";
      const isNetworkError =
        message.includes("Failed to fetch") ||
        message.includes("NetworkError") ||
        message.includes("Load failed");

      if (isNetworkError) {
        console.warn("Backend offline. Utilizando autenticação simulada em memória para testes locais.");
        const mockUser: User = {
          id: "demo-user-1",
          name: email.split("@")[0] || "Usuário",
          email,
        };
        applyAuthenticatedSession(
          {
            user: mockUser,
            token: "mock-jwt-token-" + Date.now(),
          },
          "offline"
        );
        return;
      }

      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (name: string, email: string, password: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_URL}/auth/register`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || "Erro ao criar conta.");
      }

      const data: AuthResponse = await response.json();
      applyAuthenticatedSession(data, "api");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Erro no cadastro";
      const isNetworkError =
        message.includes("Failed to fetch") ||
        message.includes("NetworkError") ||
        message.includes("Load failed");

      if (isNetworkError) {
        console.warn("Backend offline. Criando sessão temporária em memória.");
        const mockUser: User = {
          id: crypto.randomUUID(),
          name,
          email,
        };
        applyAuthenticatedSession(
          {
            user: mockUser,
            token: "mock-jwt-token-" + Date.now(),
          },
          "offline"
        );
        return;
      }

      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const loginDemo = () => {
    const demoUser: User = {
      id: "demo-user-1",
      name: "Rafael Ricetti",
      email: "rafael@exemplo.com",
    };
    applyAuthenticatedSession(
      {
        user: demoUser,
        token: "demo-jwt-token-bolsocerto",
      },
      "demo"
    );
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    clearAllSessionData();
    if (typeof fetch === "function") {
      Promise.resolve(
        fetch(`${API_URL}/auth/logout`, {
          method: "POST",
          credentials: "include",
        })
      ).catch(() => {
        // Ignora erro caso backend esteja offline no momento do logout
      });
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user,
        isLoading,
        login,
        register,
        logout,
        loginDemo,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useOptionalAuth() {
  return useContext(AuthContext);
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve ser utilizado dentro de um AuthProvider");
  }
  return context;
}
