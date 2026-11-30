const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const backDir = path.resolve(__dirname, "..");
const envPath = path.join(backDir, ".env");
const schemaPath = path.join(backDir, "prisma", "schema.prisma");

const COMPROMISED_PATTERNS = [
  "FeijaoComFarinha",
  "Z1t29N4XjkUOsrc5",
  "sua_chave_secreta_jwt_forte_aqui",
  "gere_uma_chave_aleatoria_de_pelo_menos_32_bytes",
];

// 1. Se não existir back/.env e não houver DATABASE_URL no ambiente (ex.: novo PC clonado),
// gera um .env local seguro com SQLite e um JWT_SECRET criptográfico único por máquina.
if (!fs.existsSync(envPath) && !process.env.DATABASE_URL) {
  const randomJwtSecret = crypto.randomBytes(32).toString("hex");
  const defaultEnvContent = [
    "# Gerado automaticamente para desenvolvimento local (não versionado no Git)",
    'DATABASE_URL="file:./dev.db"',
    `JWT_SECRET="${randomJwtSecret}"`,
    "PORT=3333",
    'CORS_ORIGIN="http://localhost:8080"',
    "",
  ].join("\n");

  fs.writeFileSync(envPath, defaultEnvContent, "utf8");
  console.log("✅ [setup-env] Arquivo back/.env criado automaticamente com JWT_SECRET seguro e banco local SQLite (file:./dev.db).");
} else if (fs.existsSync(envPath)) {
  // Verifica e rotaciona automaticamente credenciais fracas/expostas no back/.env local
  let envContent = fs.readFileSync(envPath, "utf8");
  let rotated = false;

  if (COMPROMISED_PATTERNS.some((pattern) => envContent.includes(pattern))) {
    const newJwtSecret = crypto.randomBytes(32).toString("hex");
    envContent = envContent.replace(
      /^\s*JWT_SECRET\s*=\s*.*$/m,
      `JWT_SECRET="${newJwtSecret}"`
    );

    if (envContent.includes("Z1t29N4XjkUOsrc5")) {
      envContent = envContent.replace(
        /^\s*DATABASE_URL\s*=\s*.*$/m,
        'DATABASE_URL="file:./dev.db"'
      );
    }
    rotated = true;
  }

  if (rotated) {
    fs.writeFileSync(envPath, envContent, "utf8");
    console.log("🔐 [setup-env] Credenciais expostas/fracas detectadas no back/.env foram rotacionadas automaticamente.");
  }
}

// 2. Lê DATABASE_URL do ambiente ou do back/.env para alinhar o provider do Prisma (sqlite vs postgresql)
let dbUrl = process.env.DATABASE_URL || "";
if (!dbUrl && fs.existsSync(envPath)) {
  const envText = fs.readFileSync(envPath, "utf8");
  const match = envText.match(/^\s*DATABASE_URL\s*=\s*["']?([^"'\r\n]+)["']?/m);
  if (match) {
    dbUrl = match[1].trim();
  }
}

if (dbUrl && fs.existsSync(schemaPath)) {
  const isSqlite = dbUrl.startsWith("file:");
  const targetProvider = isSqlite ? "sqlite" : "postgresql";
  const schemaContent = fs.readFileSync(schemaPath, "utf8");
  const updatedSchema = schemaContent.replace(
    /provider\s*=\s*"(postgresql|sqlite)"/,
    `provider = "${targetProvider}"`
  );

  if (updatedSchema !== schemaContent) {
    fs.writeFileSync(schemaPath, updatedSchema, "utf8");
    console.log(`🔄 [setup-env] Prisma provider ajustado automaticamente para "${targetProvider}" conforme DATABASE_URL.`);
  }
}
