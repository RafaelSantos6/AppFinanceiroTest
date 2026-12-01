import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { enforceFrameBusting, sanitizeCurrentBrowserUrl } from "@/lib/url-security";
import { purgeSensitiveLocalStorage } from "@/lib/session";

// Proteção imediata na inicialização: remove tokens/credenciais da URL, limpa localStorage legado e previne Clickjacking
sanitizeCurrentBrowserUrl();
purgeSensitiveLocalStorage();
enforceFrameBusting();

createRoot(document.getElementById("root")!).render(<App />);
