# 💰 BolsoCerto (AppFinanceiroTest)

Sistema web de gestão financeira pessoal (contas, transações recorrentes/parceladas, orçamentos mensais, categorias e metas financeiras), construído com arquitetura separada entre **Frontend (`front/`)** e **Backend (`back/`)**.

> Inspirado por [jacksjm/my-money-mate](https://github.com/jacksjm/my-money-mate.git).

---

## 📁 Estrutura do Repositório

```text
AppFinanceiroTest/
├── front/                 # Aplicação Web SPA (React 18 + TypeScript + Vite + Tailwind + Shadcn UI)
│   ├── src/
│   │   ├── components/    # Componentes visuais e formulários
│   │   ├── contexts/      # Contextos de Autenticação (AuthContext) e Finanças (FinanceContext)
│   │   ├── hooks/         # Hooks customizados (useFinanceData, etc.)
│   │   ├── lib/           # Cliente HTTP (api.ts), utilitários e tipos
│   │   ├── pages/         # Páginas da aplicação (Dashboard, Transactions, Accounts, Budgets, Goals, Reports)
│   │   └── test/          # Testes unitários e de integração (Vitest + Testing Library)
│   └── package.json
├── back/                  # API RESTful (Node.js + Express + TypeScript + Prisma ORM + SQLite)
│   ├── prisma/            # Schema do banco de dados (schema.prisma) e seed inicial
│   ├── src/
│   │   ├── controllers/   # Regras de negócio e validação Zod (auth, accounts, budgets, categories, goals, transactions)
│   │   ├── middlewares/   # Middleware de autenticação JWT (auth.ts)
│   │   ├── routes/        # Definição de rotas protegidas da API
│   │   ├── utils/         # Cálculos financeiros e geração de recorrências
│   │   ├── prisma.ts      # Instância singleton do Prisma Client
│   │   └── server.ts      # Configuração do Express, CORS e Headers de Segurança
│   ├── tests/             # Testes unitários dos controllers, middlewares e utilitários (Vitest)
│   └── package.json
├── vercel.json            # Configuração de build, rotas SPA e headers de segurança para deploy na Vercel
└── package.json           # Scripts unificados para execução na raiz do monorepo
```

---

## 🚀 Como Executar o Projeto (Qualquer PC / Plug-and-Play)

O projeto conta com um **bootstrap automático de ambiente** (`back/scripts/setup-env.js`) que mantém a segurança do repositório público (nenhuma senha ou chave real vai para o Git) e, ao mesmo tempo, permite rodar em qualquer computador novo com apenas 2 comandos:

```bash
# 1. Instala dependências (front + back), gera automaticamente o back/.env (se não existir)
#    com uma chave JWT_SECRET criptográfica única da máquina e configura o banco local SQLite:
npm run setup

# 2. Sobe Frontend (http://localhost:8080) e Backend (http://localhost:3333) simultaneamente:
npm run dev
```

> **Como funciona em outros PCs vs. Produção (Supabase/Render)?**
> - **Em um PC novo (sem `.env`)**: Ao rodar `npm run setup`, `npm run setup:back` ou `npm run dev`, o script [`back/scripts/setup-env.js`](./back/scripts/setup-env.js) detecta que `back/.env` não existe e cria um automaticamente com `DATABASE_URL="file:./dev.db"` (SQLite local, sem precisar de servidor externo) e gera um `JWT_SECRET` aleatório de 256 bits (`crypto.randomBytes(32)`) exclusivo para aquela máquina.
> - **Conectando ao PostgreSQL / Supabase**: Se o seu `back/.env` (ou variável de ambiente no Render) tiver uma URL `postgresql://...`, o script mantém suas credenciais intactas e ajusta automaticamente o provider do Prisma para `postgresql`.

### Outros Comandos Úteis

```bash
# Configurar/atualizar apenas o banco de dados do backend (Prisma Generate + Push + Seed)
npm run setup:back

# Executar suíte completa de testes (Front + Back)
npm run test

# Gerar build de produção
npm run build:all
```

---

## 🔐 Segurança Web e Mitigação de Vulnerabilidades

O projeto foi desenhado e revisado aplicando práticas de defesa em profundidade (*Defense in Depth*) nas camadas de **versionamento**, **transporte HTTP**, **autenticação/sessão**, **validação de entrada** e **acesso a dados**. Abaixo está o detalhamento de como cada vulnerabilidade foi mitigada e onde foi aplicada no código:

---

### 1. Proteção de Segredos e `.gitignore`

- **Risco**: Vazamento acidental de chaves privadas (`JWT_SECRET`), credenciais de banco de dados (`DATABASE_URL`), arquivos de banco SQLite locais (`.db` com dados de usuários) ou artefatos de build no histórico do Git.
- **Como foi mitigado e aplicado no código**:
  - O arquivo [`.gitignore`](./.gitignore) bloqueia explicitamente qualquer arquivo de ambiente (`.env`, `.env.*`, `back/.env`, `front/.env`), permitindo apenas os templates seguros (`!.env.example`, `!back/.env.example`, `!front/.env.example`).
  - Bancos de dados SQLite e seus arquivos de journal/WAL (`back/prisma/*.db`, `*.db-journal`, `*.db-shm`, `*.db-wal`, `*.sqlite`, `*.sqlite3`) e chaves criptográficas (`*.pem`, `*.key`, `*.crt`, `*.p12`) são bloqueados no versionamento.
  - Arquivos de exemplo ([`front/.env.example`](./front/.env.example) e [`back/.env.example`](./back/.env.example)) documentam as variáveis necessárias sem expor segredos reais.

---

### 2. Hardcoded SQL (Uso de ORM em vez de SQL concatenado)

- **Risco**: Consultas SQL escritas manualmente e espalhadas pelos controllers dificultam manutenção, auditoria de tipos e frequentemente levam a concatenação insegura de strings.
- **Como foi mitigado e aplicado no código**:
  - **Nenhuma query SQL bruta (`$queryRawUnsafe` ou strings `SELECT/INSERT/UPDATE`) é utilizada no código.**
  - Toda a persistência é abstraída pelo **Prisma ORM** ([`back/prisma/schema.prisma`](./back/prisma/schema.prisma) e [`back/src/prisma.ts`](./back/src/prisma.ts)), utilizando métodos fortemente tipados como `findMany`, `findFirst`, `findUnique`, `create`, `update` e `delete`.
  - Exemplo aplicado em [`back/src/controllers/accounts.controller.ts`](./back/src/controllers/accounts.controller.ts):
    ```ts
    const accounts = await prisma.account.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
    });
    ```

---

### 3. SQL Injection (Injeção de SQL)

- **Risco**: Inserção de comandos SQL maliciosos (ex.: `' OR '1'='1'; DROP TABLE Transaction; --`) por meio de campos de formulário, parâmetros de rota (`:id`) ou query strings.
- **Como foi mitigado e aplicado no código**:
  1. **Prepared Statements / Queries Parametrizadas pelo Prisma Engine**: O Prisma Client converte todas as chamadas (`where`, `data`) em *prepared statements* parametrizados no driver SQLite, tratando qualquer entrada do usuário estritamente como literal de dado e nunca como comando executável.
  2. **Validação Prévia de Tipos com Zod**: Antes de qualquer consulta chegar ao Prisma, o payload passa por validação de schema com `zod` (`z.string()`, `z.number()`, `z.enum()`), rejeitando objetos malformados com erro `400 Bad Request`.
  - Exemplo aplicado em [`back/src/controllers/auth.controller.ts`](./back/src/controllers/auth.controller.ts):
    ```ts
    const parseResult = loginSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ message: "E-mail e senha são obrigatórios." });
      return;
    }
    const normalizedEmail = parseResult.data.email.toLowerCase().trim();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail }, // Query parametrizada pelo Prisma
    });
    ```

---

### 4. Cross-Site Scripting — XSS

- **Risco**: Injeção de scripts maliciosos (`<script>...</script>`, `onerror=...`) em campos como descrição de transação, nome de meta ou categoria, visando executar código JavaScript no navegador da vítima.
- **Como foi mitigado e aplicado no código**:
  1. **Escape Automático no React (JSX)**: No frontend (`front/src/pages/` e `front/src/components/`), todos os dados vindos da API (descrições, nomes de contas, categorias e metas) são renderizados via expressões JSX (`{tx.description}`, `{goal.name}`), que o React escapa automaticamente no DOM (convertendo `<`, `>`, `&`, `"` e `'` em entidades seguras). Não há uso de `dangerouslySetInnerHTML` com dados de usuários.
  2. **Headers HTTP Anti-XSS e Anti-Clickjacking no Frontend, Backend e na Vercel**:
     - Em [`front/vite.config.ts`](./front/vite.config.ts), [`front/src/lib/security-headers.ts`](./front/src/lib/security-headers.ts), [`back/src/server.ts`](./back/src/server.ts) e [`vercel.json`](./vercel.json), são enviados os cabeçalhos:
       - `Content-Security-Policy` estrita (`default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'`, entre outras diretivas explícitas)
       - `X-Content-Type-Options: nosniff` (impede que o navegador execute arquivos de texto/JSON como HTML/JS via MIME-sniffing)
       - `X-XSS-Protection: 1; mode=block`
       - `X-Frame-Options: DENY` e `frame-ancestors 'none'` (previnem Clickjacking por incorporação em iframes)
  3. **Higienização e Tipagem na Entrada**: Strings são higienizadas com `.trim()` e restritas a valores esperados (`z.enum(["income", "expense"])`, `z.enum(["bank", "cash", "credit", "savings"])`) nos schemas Zod do backend.

---

### 5. Cross-Site Request Forgery — CSRF

- **Risco**: Induzir o navegador autenticado do usuário, a partir de um site terceiro malicioso, a disparar requisições de transferência/criação/exclusão.
- **Como foi mitigado e aplicado no código**:
  1. **Cookie `HttpOnly` com `SameSite` + Token em Memória Volátil (`Authorization: Bearer`)**:
     - Nenhum token JWT ou dado sensível é salvo em `localStorage`.
     - Em [`front/src/lib/session.ts`](./front/src/lib/session.ts) e [`front/src/lib/api.ts`](./front/src/lib/api.ts), o token permanece exclusivamente em memória RAM na aba ativa e o backend emite um cookie `HttpOnly` (`SameSite=Lax` em dev / `Secure` em produção).
  2. **Content-Type Estrito (`application/json`) e Whitelist de Origens no CORS**:
     - Todas as rotas de mutação exigem `Content-Type` controlado e passam pela verificação de origem permitida no middleware `cors` em [`back/src/server.ts`](./back/src/server.ts) (`CORS_ORIGIN`).

---

### 6. Mass Assignment (Atribuição em Massa)

- **Risco**: Um atacante enviar campos extras não autorizados no corpo JSON da requisição (ex.: `{"name": "Conta", "userId": "id-de-outro-usuario", "id": "uuid-forjado"}` ou `{"password": "..."}`) para sobrescrever colunas sensíveis no banco de dados.
- **Como foi mitigado e aplicado no código**:
  1. **Whitelisting Estrito com Schemas Zod (Criação e Atualização)**:
     - Em todos os controllers ([`accounts.controller.ts`](./back/src/controllers/accounts.controller.ts), [`budgets.controller.ts`](./back/src/controllers/budgets.controller.ts), [`categories.controller.ts`](./back/src/controllers/categories.controller.ts), [`goals.controller.ts`](./back/src/controllers/goals.controller.ts), [`transactions.controller.ts`](./back/src/controllers/transactions.controller.ts)), `req.body` **nunca é repassado diretamente ao Prisma**.
     - O objeto `req.body` passa por `schema.safeParse(req.body)` (ou `updateSchema.safeParse(req.body)`), que por padrão no Zod faz **strip (remoção)** de qualquer propriedade que não esteja explicitamente declarada no schema (como `id`, `userId`, `createdAt`).
     - Exemplo em [`back/src/controllers/accounts.controller.ts`](./back/src/controllers/accounts.controller.ts):
       ```ts
       const updateAccountSchema = z.object({
         name: z.string().trim().min(1, "Nome da conta é obrigatório").optional(),
         type: z.enum(["bank", "cash", "credit", "savings"]).optional(),
         balance: z.number().optional(),
       });
       // Propriedades extras como userId ou id são descartadas pelo Zod:
       const parsed = updateAccountSchema.safeParse(req.body);
       const updated = await prisma.account.update({
         where: { id },
         data: parsed.data,
       });
       ```
  2. **Vínculo de Propriedade (`userId`) Exclusivamente pelo Token JWT**:
     - O `userId` utilizado em criações e filtros vem sempre de `req.userId` (extraído e verificado criptograficamente pelo [`authMiddleware`](./back/src/middlewares/auth.ts)), ignorando qualquer `userId` enviado pelo cliente.
  3. **Projeção Explícita de Campos no Retorno (`select`)**:
     - Em [`back/src/controllers/auth.controller.ts`](./back/src/controllers/auth.controller.ts), as consultas de usuário usam `select: { id: true, name: true, email: true, avatarUrl: true }`, garantindo que o hash da senha (`password`) jamais seja retornado nas respostas da API.

---

### 7. Gerenciamento Seguro de Sessão e Remoção de Tokens em URLs

- **Risco**: Exposição de tokens JWT e dados financeiros sensíveis em `localStorage` (acessível via scripts) ou vazamento de credenciais/tokens em parâmetros de URL (histórico do navegador, cabeçalhos `Referer` e logs de servidor).
- **Como foi mitigado e aplicado no código**:
  1. **Sessão em Memória Volátil + Cookie `HttpOnly` (Sem `localStorage`)**:
     - Os tokens JWT são assinados com expiração de 24h (`jwt.sign(..., { expiresIn: "24h" })`) e enviados em cookie `HttpOnly` em [`back/src/controllers/auth.controller.ts`](./back/src/controllers/auth.controller.ts), mantendo cópia apenas em memória volátil (`RAM`) em [`front/src/lib/session.ts`](./front/src/lib/session.ts). Chaves legadas no `localStorage` são automaticamente removidas na inicialização e no `logout()` (`POST /api/auth/logout`).
  2. **Sanitização e Bloqueio Estrito de Credenciais/Tokens em URLs**:
     - No frontend ([`front/src/lib/url-security.ts`](./front/src/lib/url-security.ts)), qualquer parâmetro sensível (`token`, `access_token`, `jwt`, `password`, `senha`, `secret`, etc.) presente na query string ou no hash é removido imediatamente via `window.history.replaceState`, e requisições de saída com credenciais na URL são bloqueadas por `assertSafeRequestUrl`.
     - No backend ([`back/src/middlewares/auth.ts`](./back/src/middlewares/auth.ts)), o middleware `rejectSensitiveUrlParamsMiddleware` rejeita com `400 Bad Request` qualquer requisição que tente trafegar tokens ou senhas na URL.

---

### 8. Outras Vulnerabilidades Relevantes Mitigadas

- **Prevenção de IDOR (*Insecure Direct Object Reference*) / Controle de Acesso Horizontal**:
  - Todas as rotas de atualização (`PUT /:id`) e exclusão (`DELETE /:id`) verificam se o registro pertence ao usuário autenticado antes de modificar ou remover:
    ```ts
    const existing = await prisma.goal.findFirst({
      where: { id, userId }, // Garante que o recurso pertence ao usuário do token
    });
    if (!existing) {
      res.status(404).json({ message: "Meta financeira não encontrada." });
      return;
    }
    ```
  - Isso impede que um usuário autenticado altere ou apague contas, transações, orçamentos ou metas de outro usuário apenas adivinhando o UUID.
- **Hashing Seguro de Senhas (`bcryptjs`) e Prevenção de Enumeração de Usuários**:
  - Senhas nunca são salvas em texto puro; utiliza-se `bcrypt.hash(password, 10)` (10 rounds de *salt*) no cadastro e `bcrypt.compare()` no login ([`back/src/controllers/auth.controller.ts`](./back/src/controllers/auth.controller.ts)).
  - No login, tanto para e-mail inexistente quanto para senha incorreta, a API retorna a mesma mensagem genérica (`"E-mail ou senha incorretos."` com status `401`), dificultando ataques de enumeração de contas.
- **Limitação de Payload (Prevenção de DoS) e Ocultação de Stack**:
  - Em [`back/src/server.ts`](./back/src/server.ts), `express.json({ limit: "50kb" })` bloqueia payloads JSON gigantes que poderiam exaurir memória/CPU, e `app.disable("x-powered-by")` omite a assinatura padrão do Express nos cabeçalhos HTTP.
- **Atomicidade em Operações Financeiras (Prevenção de *Race Conditions* / Estado Inconsistente)**:
  - Em [`back/src/controllers/transactions.controller.ts`](./back/src/controllers/transactions.controller.ts), a criação, edição e exclusão de transações e a respectiva atualização do saldo bancário (`account.balance`) são executadas dentro de transações atômicas do banco (`prisma.$transaction`), garantindo consistência total caso ocorra qualquer falha intermediária.
