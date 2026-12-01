import type { Account, Budget, Category, Goal, Transaction } from "./mock-data";
import type { ChildAccountSummary } from "./api";

export const LEGACY_SENSITIVE_LOCAL_STORAGE_KEYS = [
  "ledger_auth_token",
  "ledger_auth_user",
  "ledger_transactions",
  "ledger_accounts",
  "ledger_budgets",
  "ledger_categories",
  "ledger_goals",
  "ledger_parental_children",
] as const;

export const LEGACY_SENSITIVE_LOCAL_STORAGE_PREFIXES = [
  "ledger_auth_",
  "ledger_transactions_",
  "ledger_accounts_",
  "ledger_budgets_",
  "ledger_categories_",
  "ledger_goals_",
  "ledger_parental_children_",
] as const;

const SESSION_META_KEY = "ledger_session_meta";

export interface EphemeralSessionMeta {
  mode: "api" | "demo" | "offline";
  user?: {
    id: string;
    name: string;
    role?: "ADULT" | "CHILD";
  };
}

interface UserFinanceMemorySnapshot {
  transactions?: Transaction[];
  accounts?: Account[];
  budgets?: Budget[];
  categories?: Category[];
  goals?: Goal[];
}

// Token JWT mantido estritamente em memória volátil (RAM) — nunca em localStorage ou sessionStorage
let memoryAuthToken: string | null = null;

// Cache em memória volátil para fallback durante a aba aberta (substitui persistência sensível em localStorage)
const memoryFinanceStore = new Map<string, UserFinanceMemorySnapshot>();
const memoryChildrenStore = new Map<string, ChildAccountSummary[]>();
let pendingChildViewId: string | null = null;

export function purgeSensitiveLocalStorage(): void {
  if (typeof window === "undefined" || !window.localStorage) return;

  try {
    for (const key of LEGACY_SENSITIVE_LOCAL_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }

    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (
        key &&
        LEGACY_SENSITIVE_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
      ) {
        keysToRemove.push(key);
      }
    }

    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignora falhas caso Web Storage esteja bloqueado pelo navegador
  }
}

export function getSessionToken(): string | null {
  return memoryAuthToken;
}

export function setSessionToken(token: string | null): void {
  memoryAuthToken = token;
}

export function saveEphemeralSessionMeta(meta: EphemeralSessionMeta): void {
  if (typeof window === "undefined" || !window.sessionStorage) return;
  try {
    // Para sessões reais de API, armazena apenas o indicador de modo (sem token, e-mail ou dados financeiros)
    const sanitized: EphemeralSessionMeta =
      meta.mode === "api"
        ? { mode: "api" }
        : {
            mode: meta.mode,
            user: meta.user
              ? {
                  id: meta.user.id,
                  name: meta.user.name,
                  ...(meta.user.role ? { role: meta.user.role } : {}),
                }
              : undefined,
          };
    window.sessionStorage.setItem(SESSION_META_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignora caso sessionStorage esteja indisponível
  }
}

export function readEphemeralSessionMeta(): EphemeralSessionMeta | null {
  if (typeof window === "undefined" || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EphemeralSessionMeta>;
    if (parsed.mode !== "api" && parsed.mode !== "demo" && parsed.mode !== "offline") {
      window.sessionStorage.removeItem(SESSION_META_KEY);
      return null;
    }
    return parsed as EphemeralSessionMeta;
  } catch {
    try {
      window.sessionStorage.removeItem(SESSION_META_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}

export function clearAllSessionData(): void {
  memoryAuthToken = null;
  memoryFinanceStore.clear();
  memoryChildrenStore.clear();
  pendingChildViewId = null;

  purgeSensitiveLocalStorage();

  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(SESSION_META_KEY);
    } catch {
      // ignore
    }
  }
}

export function getMemoryFinanceSnapshot(userId: string): UserFinanceMemorySnapshot {
  return memoryFinanceStore.get(userId) ?? {};
}

export function updateMemoryFinanceSnapshot(
  userId: string,
  partial: Partial<UserFinanceMemorySnapshot>
): void {
  const current = memoryFinanceStore.get(userId) ?? {};
  memoryFinanceStore.set(userId, { ...current, ...partial });
}

export function getMemoryChildren(parentId: string): ChildAccountSummary[] {
  return memoryChildrenStore.get(parentId) ?? [];
}

export function setMemoryChildren(parentId: string, list: ChildAccountSummary[]): void {
  memoryChildrenStore.set(parentId, [...list]);
}

export function setPendingChildView(childId: string | null): void {
  pendingChildViewId = childId;
}

export function consumePendingChildView(): string | null {
  const id = pendingChildViewId;
  pendingChildViewId = null;
  return id;
}
