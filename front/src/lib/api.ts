import { Account, Budget, Transaction, Category, Goal } from "./mock-data";
import { getSessionToken } from "./session";
import { assertSafeRequestUrl } from "./url-security";

export interface ChildAccountSummary {
  id: string;
  name: string;
  email: string;
  role: "CHILD";
  parentId: string;
  spendingLimit?: number | null;
  createdAt?: string;
  totalBalance: number;
  totalExpenses: number;
  totalIncome: number;
  transactionCount: number;
}

export interface ChildOverview {
  child: {
    id: string;
    name: string;
    email: string;
    role: "CHILD";
    parentId: string;
    spendingLimit?: number | null;
    createdAt?: string;
  };
  totalBalance: number;
  totalExpenses: number;
  totalIncome: number;
  accounts: Account[];
  transactions: Transaction[];
  goals: Goal[];
  spendingByCategory: {
    category: string;
    amount: number;
    icon: string;
    color: string;
  }[];
}

export interface CreateChildPayload {
  name: string;
  email: string;
  password: string;
  spendingLimit?: number | null;
  initialBalance?: number;
}

const rawUrl = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:3333" : "https://appfinanceiro-api.onrender.com");
const API_BASE_URL = rawUrl.endsWith("/api") ? rawUrl : `${rawUrl}/api`;

function getAuthHeader(): Record<string, string> {
  const token = getSessionToken();
  if (token && !token.startsWith("demo-") && !token.startsWith("mock-")) {
    return { Authorization: `Bearer ${token}` };
  }
  return {};
}

function safeApiFetch(url: string, init?: RequestInit): Promise<Response> {
  assertSafeRequestUrl(url);
  return fetch(url, {
    credentials: "include",
    ...init,
  });
}

export const api = {
  async checkHealth(): Promise<boolean> {
    try {
      assertSafeRequestUrl(`${API_BASE_URL}/health`);
      const res = await fetch(`${API_BASE_URL}/health`, { method: "GET" });
      return res.ok;
    } catch {
      return false;
    }
  },

  // Auth
  async login(email: string, password: string) {
    const res = await safeApiFetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Erro no login");
    return data;
  },

  async register(name: string, email: string, password: string) {
    const res = await safeApiFetch(`${API_BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Erro no cadastro");
    return data;
  },

  async logout(): Promise<void> {
    await safeApiFetch(`${API_BASE_URL}/auth/logout`, {
      method: "POST",
    });
  },

  async getMe() {
    const res = await safeApiFetch(`${API_BASE_URL}/auth/me`, {
      method: "GET",
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Sessão inválida");
    return res.json();
  },

  // Transactions
  async getTransactions(): Promise<Transaction[]> {
    const res = await safeApiFetch(`${API_BASE_URL}/transactions`, {
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao carregar transações");
    return res.json();
  },

  async createTransaction(tx: Omit<Transaction, "id"> | FormData): Promise<Transaction> {
    const isFormData = typeof FormData !== "undefined" && tx instanceof FormData;
    const res = await safeApiFetch(`${API_BASE_URL}/transactions`, {
      method: "POST",
      headers: {
        ...(!isFormData ? { "Content-Type": "application/json" } : {}),
        ...getAuthHeader(),
      },
      body: isFormData ? tx : JSON.stringify(tx),
    });
    if (!res.ok) throw new Error("Erro ao salvar transação");
    return res.json();
  },

  async updateTransaction(id: string, tx: Partial<Transaction> | FormData): Promise<Transaction> {
    const isFormData = typeof FormData !== "undefined" && tx instanceof FormData;
    const res = await safeApiFetch(`${API_BASE_URL}/transactions/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: {
        ...(!isFormData ? { "Content-Type": "application/json" } : {}),
        ...getAuthHeader(),
      },
      body: isFormData ? tx : JSON.stringify(tx),
    });
    if (!res.ok) throw new Error("Erro ao atualizar transação");
    return res.json();
  },

  async deleteTransaction(id: string, deleteAllFuture?: boolean): Promise<void> {
    const url = new URL(`${API_BASE_URL}/transactions/${encodeURIComponent(id)}`);
    if (deleteAllFuture) {
      url.searchParams.append("deleteAllFuture", "true");
    }
    const res = await safeApiFetch(url.toString(), {
      method: "DELETE",
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao remover transação");
  },

  async downloadTransactionReceipt(id: string): Promise<Blob> {
    const res = await safeApiFetch(`${API_BASE_URL}/transactions/${encodeURIComponent(id)}/receipt`, {
      method: "GET",
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao baixar comprovante");
    return res.blob();
  },

  // Accounts
  async getAccounts(): Promise<Account[]> {
    const res = await safeApiFetch(`${API_BASE_URL}/accounts`, {
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao carregar contas");
    return res.json();
  },

  async createAccount(acc: Omit<Account, "id">): Promise<Account> {
    const res = await safeApiFetch(`${API_BASE_URL}/accounts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(acc),
    });
    if (!res.ok) throw new Error("Erro ao salvar conta");
    return res.json();
  },

  async updateAccount(id: string, acc: Partial<Account>): Promise<Account> {
    const res = await safeApiFetch(`${API_BASE_URL}/accounts/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(acc),
    });
    if (!res.ok) throw new Error("Erro ao atualizar conta");
    return res.json();
  },

  async deleteAccount(id: string): Promise<void> {
    const res = await safeApiFetch(`${API_BASE_URL}/accounts/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao remover conta");
  },

  // Budgets
  async getBudgets(): Promise<Budget[]> {
    const res = await safeApiFetch(`${API_BASE_URL}/budgets`, {
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao carregar orçamentos");
    return res.json();
  },

  async createBudget(b: Omit<Budget, "id">): Promise<Budget> {
    const res = await safeApiFetch(`${API_BASE_URL}/budgets`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(b),
    });
    if (!res.ok) throw new Error("Erro ao salvar orçamento");
    return res.json();
  },

  async updateBudget(id: string, b: Partial<Budget>): Promise<Budget> {
    const res = await safeApiFetch(`${API_BASE_URL}/budgets/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(b),
    });
    if (!res.ok) throw new Error("Erro ao atualizar orçamento");
    return res.json();
  },

  async deleteBudget(id: string): Promise<void> {
    const res = await safeApiFetch(`${API_BASE_URL}/budgets/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao remover orçamento");
  },

  // Categories
  async getCategories(): Promise<Category[]> {
    const res = await safeApiFetch(`${API_BASE_URL}/categories`, {
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao carregar categorias");
    return res.json();
  },

  async createCategory(c: Omit<Category, "id">): Promise<Category> {
    const res = await safeApiFetch(`${API_BASE_URL}/categories`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(c),
    });
    if (!res.ok) throw new Error("Erro ao salvar categoria");
    return res.json();
  },

  async deleteCategory(id: string): Promise<void> {
    const res = await safeApiFetch(`${API_BASE_URL}/categories/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao remover categoria");
  },

  // Goals
  async getGoals(): Promise<Goal[]> {
    const res = await safeApiFetch(`${API_BASE_URL}/goals`, {
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao carregar metas financeiras");
    return res.json();
  },

  async createGoal(g: Omit<Goal, "id">): Promise<Goal> {
    const res = await safeApiFetch(`${API_BASE_URL}/goals`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(g),
    });
    if (!res.ok) throw new Error("Erro ao salvar meta financeira");
    return res.json();
  },

  async updateGoal(id: string, g: Partial<Goal>): Promise<Goal> {
    const res = await safeApiFetch(`${API_BASE_URL}/goals/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(g),
    });
    if (!res.ok) throw new Error("Erro ao atualizar meta financeira");
    return res.json();
  },

  async deleteGoal(id: string): Promise<void> {
    const res = await safeApiFetch(`${API_BASE_URL}/goals/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao remover meta financeira");
  },

  // Parental Control (Controle Parental)
  async getChildren(): Promise<ChildAccountSummary[]> {
    const res = await safeApiFetch(`${API_BASE_URL}/parental/children`, {
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao carregar contas de dependentes");
    return res.json();
  },

  async createChildAccount(payload: CreateChildPayload): Promise<{ child: ChildAccountSummary; message: string }> {
    const res = await safeApiFetch(`${API_BASE_URL}/parental/children`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Erro ao criar conta da criança");
    return data;
  },

  async getChildOverview(childId: string): Promise<ChildOverview> {
    const res = await safeApiFetch(`${API_BASE_URL}/parental/children/${encodeURIComponent(childId)}/overview`, {
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao carregar gastos da criança");
    return res.json();
  },

  async updateChildAccount(
    childId: string,
    payload: { name?: string; spendingLimit?: number | null }
  ): Promise<ChildAccountSummary> {
    const res = await safeApiFetch(`${API_BASE_URL}/parental/children/${encodeURIComponent(childId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Erro ao atualizar conta da criança");
    return data;
  },

  async deleteChildAccount(childId: string): Promise<void> {
    const res = await safeApiFetch(`${API_BASE_URL}/parental/children/${encodeURIComponent(childId)}`, {
      method: "DELETE",
      headers: { ...getAuthHeader() },
    });
    if (!res.ok) throw new Error("Erro ao remover conta da criança");
  },
};