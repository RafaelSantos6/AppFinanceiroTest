export const SENSITIVE_URL_PARAM_NAMES = new Set([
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
  "client_secret",
  "api_key",
  "apikey",
  "credential",
  "credentials",
  "session",
  "session_id",
  "sid",
]);

function stripSensitiveSearchParams(rawSearch: string): {
  cleaned: string;
  modified: boolean;
} {
  if (!rawSearch || rawSearch === "?") {
    return { cleaned: "", modified: false };
  }

  const query = rawSearch.startsWith("?") ? rawSearch.slice(1) : rawSearch;
  const params = new URLSearchParams(query);
  let modified = false;

  for (const key of Array.from(params.keys())) {
    if (SENSITIVE_URL_PARAM_NAMES.has(key.toLowerCase())) {
      params.delete(key);
      modified = true;
    }
  }

  const serialized = params.toString();
  return {
    cleaned: serialized ? `?${serialized}` : "",
    modified,
  };
}

function stripSensitiveHash(rawHash: string): {
  cleaned: string;
  modified: boolean;
} {
  if (!rawHash || rawHash === "#") {
    return { cleaned: "", modified: false };
  }

  const content = rawHash.startsWith("#") ? rawHash.slice(1) : rawHash;

  // Caso 1: Hash em formato de rota com query (#/rota?token=xyz)
  const queryIdx = content.indexOf("?");
  if (queryIdx !== -1) {
    const pathPart = content.slice(0, queryIdx);
    const searchResult = stripSensitiveSearchParams(content.slice(queryIdx));
    if (!searchResult.modified) {
      return { cleaned: rawHash, modified: false };
    }
    const nextHash = `${pathPart}${searchResult.cleaned}`;
    return {
      cleaned: nextHash ? `#${nextHash}` : "",
      modified: true,
    };
  }

  // Caso 2: Hash fragment estilo OAuth/implicit (#access_token=xyz&state=1)
  if (content.includes("=")) {
    const params = new URLSearchParams(content);
    let modified = false;
    for (const key of Array.from(params.keys())) {
      if (SENSITIVE_URL_PARAM_NAMES.has(key.toLowerCase())) {
        params.delete(key);
        modified = true;
      }
    }
    if (modified) {
      const serialized = params.toString();
      return {
        cleaned: serialized ? `#${serialized}` : "",
        modified: true,
      };
    }
  }

  return { cleaned: rawHash, modified: false };
}

/**
 * Remove imediatamente parâmetros contendo tokens, senhas ou credenciais
 * da barra de endereços e do histórico de navegação (window.history.replaceState).
 */
export function sanitizeCurrentBrowserUrl(): boolean {
  if (typeof window === "undefined" || !window.location || !window.history) {
    return false;
  }

  const { pathname, search, hash } = window.location;
  const searchResult = stripSensitiveSearchParams(search);
  const hashResult = stripSensitiveHash(hash);

  if (!searchResult.modified && !hashResult.modified) {
    return false;
  }

  const cleanRelativeUrl = `${pathname}${searchResult.cleaned}${hashResult.cleaned}`;
  window.history.replaceState(window.history.state, "", cleanRelativeUrl);
  return true;
}

/**
 * Garante que nenhuma requisição HTTP do cliente envie tokens ou credenciais na URL.
 */
export function assertSafeRequestUrl(rawUrl: string): void {
  const base =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "http://localhost";
  const parsed = new URL(rawUrl, base);

  for (const key of parsed.searchParams.keys()) {
    if (SENSITIVE_URL_PARAM_NAMES.has(key.toLowerCase())) {
      throw new Error(
        `Bloqueado por segurança: o parâmetro sensível "${key}" não pode ser enviado na URL.`
      );
    }
  }
}

/**
 * Defesa adicional em tempo de execução contra Clickjacking caso o navegador
 * esteja em ambiente legado sem suporte a frame-ancestors / X-Frame-Options.
 */
export function enforceFrameBusting(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.self !== window.top) {
      document.documentElement.style.display = "none";
      return true;
    }
  } catch {
    // Acesso cross-origin a window.top bloqueado confirma incorporação em iframe externo
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.style.display = "none";
    }
    return true;
  }
  return false;
}
