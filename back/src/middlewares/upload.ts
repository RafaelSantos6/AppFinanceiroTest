// back/src/middlewares/upload.ts
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";

export const uploadDir = path.resolve(__dirname, "..", "..", "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf"]);

export function generateSecureReceiptFilename(originalname: string, mimetype?: string): string {
  const rawExt = path.extname(originalname || "").toLowerCase();
  const safeExt = ALLOWED_EXTENSIONS.has(rawExt)
    ? rawExt
    : (mimetype && MIME_TO_EXT[mimetype]) || ".bin";
  const unpredictableId = crypto.randomUUID();
  return `cupom-${unpredictableId}${safeExt}`;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    cb(null, generateSecureReceiptFilename(file.originalname, file.mimetype));
  },
});

const fileFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  const allowedMimes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
  ];

  if (allowedMimes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Formato inválido. Envie apenas PDF, JPG, PNG ou WEBP."));
  }
};

export const uploadReceipt = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // Limite de 5MB
});