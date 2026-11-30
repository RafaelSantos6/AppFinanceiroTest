import { Response } from "express";
import { AuthenticatedRequest } from "../middlewares/auth";
import { prisma } from "../prisma";
import { z } from "zod";
import path from "path";
import fs from "fs";
import { uploadDir } from "../middlewares/upload";

import { generateTransactions } from "../utils/financial";

const transactionSchema = z.object({
  amount: z.preprocess(
    (val) => (typeof val === "string" ? parseFloat(val) : val),
    z.number()
  ),
  type: z.enum(["income", "expense"]),
  category: z.string().min(1),
  description: z.string().min(1),
  date: z.string().min(1),
  paymentMethod: z.string().min(1),
  account: z.string().min(1),
  recurrenceType: z.enum(["NONE", "FIXED", "INSTALLMENT"]).optional().default("NONE"),
  installmentTotal: z.preprocess(
    (val) => (val === "" || val === undefined || val === null ? undefined : Number(val)),
    z.number().int().positive().optional()
  ),
  isPaid: z.preprocess(
    (val) => (val === "true" ? true : val === "false" ? false : val),
    z.boolean().optional().default(true)
  ),
  receiptUrl: z.string().nullable().optional(),
  receiptName: z.string().nullable().optional(),
});

export async function getTransactions(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.userId!;
    const transactions = await prisma.transaction.findMany({
      where: { userId },
      orderBy: { date: "desc" },
    });
    res.json(transactions);
  } catch (error) {
    console.error("Erro ao listar transações:", error);
    res.status(500).json({ message: "Erro ao buscar transações." });
  }
}

export async function createTransaction(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.userId!;
    const parsed = transactionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: parsed.error.errors[0]?.message || "Dados inválidos." });
      return;
    }

    const data = parsed.data;
    const uploadedFile = (req as AuthenticatedRequest & { file?: { filename: string; originalname: string } }).file;

    const receiptUrl = uploadedFile
      ? `/uploads/${uploadedFile.filename}`
      : (data.receiptUrl ?? null);

    const receiptName = uploadedFile
      ? uploadedFile.originalname
      : (data.receiptName ?? null);

    const result = await prisma.$transaction(async (tx) => {
      const transactionsToCreate = generateTransactions(data, userId);

      const createdTransactions = [];
      for (const tData of transactionsToCreate) {
        const t = await tx.transaction.create({
          data: {
            ...tData,
            ...(receiptUrl !== null ? { receiptUrl } : {}),
            ...(receiptName !== null ? { receiptName } : {}),
          },
        });
        createdTransactions.push(t);

        if (t.isPaid) {
          const matchingAccount = await tx.account.findFirst({
            where: { userId, name: t.account },
          });

          if (matchingAccount) {
            const balanceDelta = t.type === "income" ? t.amount : -t.amount;
            await tx.account.update({
              where: { id: matchingAccount.id },
              data: { balance: matchingAccount.balance + balanceDelta },
            });
          }
        }
      }

      return createdTransactions[0];
    });

    res.status(201).json(result);
  } catch (error) {
    console.error("Erro ao criar transação:", error);
    res.status(500).json({ message: "Erro ao criar transação." });
  }
}

export async function updateTransaction(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.userId!;
    const { id } = req.params;

    const existing = await prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      res.status(404).json({ message: "Transação não encontrada." });
      return;
    }

    const parsed = transactionSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: "Dados inválidos." });
      return;
    }
    const data = parsed.data;
    const uploadedFile = (req as AuthenticatedRequest & { file?: { filename: string; originalname: string } }).file;

    if (uploadedFile) {
      data.receiptUrl = `/uploads/${uploadedFile.filename}`;
      data.receiptName = uploadedFile.originalname;
    }

    const result = await prisma.$transaction(async (tx) => {
      // Reverter saldo da conta antiga (apenas se estava pago)
      if (existing.isPaid) {
        const oldAccount = await tx.account.findFirst({
          where: { userId, name: existing.account },
        });
        if (oldAccount) {
          const revertDelta = existing.type === "income" ? -existing.amount : existing.amount;
          await tx.account.update({
            where: { id: oldAccount.id },
            data: { balance: oldAccount.balance + revertDelta },
          });
        }
      }

      // Atualizar transação
      const updatedTx = await tx.transaction.update({
        where: { id },
        data,
      });

      // Aplicar novo saldo na conta (apenas se estiver pago)
      if (updatedTx.isPaid) {
        const newAccount = await tx.account.findFirst({
          where: { userId, name: updatedTx.account },
        });
        if (newAccount) {
          const applyDelta = updatedTx.type === "income" ? updatedTx.amount : -updatedTx.amount;
          await tx.account.update({
            where: { id: newAccount.id },
            data: { balance: newAccount.balance + applyDelta },
          });
        }
      }

      return updatedTx;
    });

    res.json(result);
  } catch (error) {
    console.error("Erro ao atualizar transação:", error);
    res.status(500).json({ message: "Erro ao atualizar transação." });
  }
}

export async function deleteTransaction(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.userId!;
    const { id } = req.params;
    const { deleteAllFuture } = req.query;

    const existing = await prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      res.status(404).json({ message: "Transação não encontrada." });
      return;
    }

    await prisma.$transaction(async (tx) => {
      let toDelete = [existing];

      if (deleteAllFuture === "true" && existing.recurrenceGroupId) {
        const futureTxs = await tx.transaction.findMany({
          where: {
            userId,
            recurrenceGroupId: existing.recurrenceGroupId,
            date: { gte: existing.date },
          },
        });
        toDelete = futureTxs;
      }

      for (const t of toDelete) {
        if (t.isPaid) {
          const account = await tx.account.findFirst({
            where: { userId, name: t.account },
          });
          if (account) {
            const revertDelta = t.type === "income" ? -t.amount : t.amount;
            await tx.account.update({
              where: { id: account.id },
              data: { balance: account.balance + revertDelta },
            });
          }
        }

        await tx.transaction.delete({
          where: { id: t.id },
        });
      }
    });

    res.json({ message: "Transação removida com sucesso." });
  } catch (error) {
    console.error("Erro ao deletar transação:", error);
    res.status(500).json({ message: "Erro ao deletar transação." });
  }
}

export async function downloadTransactionReceipt(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.userId!;
    const { id } = req.params;

    const transaction = await prisma.transaction.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            parentId: true,
          },
        },
      },
    });

    if (!transaction || !transaction.receiptUrl) {
      res.status(404).json({ message: "Comprovante não encontrado." });
      return;
    }

    // Controle rigoroso de autorização (Anti-IDOR):
    // Apenas o próprio dono da transação ou o responsável legal (parentId) pode baixar o arquivo
    const isOwner = transaction.userId === userId;
    const isParentOfOwner = transaction.user?.parentId === userId;

    if (!isOwner && !isParentOfOwner) {
      res.status(403).json({ message: "Acesso negado a este comprovante." });
      return;
    }

    if (transaction.receiptUrl.startsWith("data:")) {
      const matches = transaction.receiptUrl.match(/^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/);
      if (!matches) {
        res.status(400).json({ message: "Formato de comprovante inválido." });
        return;
      }
      const mimeType = matches[1];
      const buffer = Buffer.from(matches[2], "base64");
      const safeDownloadName = path.basename(transaction.receiptName || "comprovante").replace(/["\r\n]/g, "");
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${safeDownloadName}"`);
      res.send(buffer);
      return;
    }

    // Prevenção de Path Traversal: extrai apenas o basename e valida dentro do diretório de uploads
    const filename = path.basename(transaction.receiptUrl);
    const resolvedUploadDir = path.resolve(uploadDir);
    const resolvedFilePath = path.resolve(resolvedUploadDir, filename);

    if (
      !resolvedFilePath.startsWith(resolvedUploadDir + path.sep) ||
      !fs.existsSync(resolvedFilePath)
    ) {
      res.status(404).json({ message: "Arquivo de comprovante não encontrado no servidor." });
      return;
    }

    const safeDownloadName = path.basename(transaction.receiptName || filename).replace(/["\r\n]/g, "");
    res.download(resolvedFilePath, safeDownloadName);
  } catch (error) {
    console.error("Erro ao baixar comprovante:", error);
    res.status(500).json({ message: "Erro ao baixar comprovante." });
  }
}

export async function downloadReceiptByFilename(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.userId!;
    const rawFilename = req.params.filename || "";
    const filename = path.basename(rawFilename);

    if (!filename || filename !== rawFilename || filename.includes("..")) {
      res.status(400).json({ message: "Nome de arquivo inválido." });
      return;
    }

    const transaction = await prisma.transaction.findFirst({
      where: {
        OR: [
          { receiptUrl: `/uploads/${filename}` },
          { receiptUrl: `/api/transactions/receipt-file/${filename}` },
        ],
      },
      include: {
        user: {
          select: {
            id: true,
            parentId: true,
          },
        },
      },
    });

    if (!transaction) {
      res.status(404).json({ message: "Comprovante não encontrado." });
      return;
    }

    const isOwner = transaction.userId === userId;
    const isParentOfOwner = transaction.user?.parentId === userId;

    if (!isOwner && !isParentOfOwner) {
      res.status(403).json({ message: "Acesso negado a este comprovante." });
      return;
    }

    const resolvedUploadDir = path.resolve(uploadDir);
    const resolvedFilePath = path.resolve(resolvedUploadDir, filename);

    if (
      !resolvedFilePath.startsWith(resolvedUploadDir + path.sep) ||
      !fs.existsSync(resolvedFilePath)
    ) {
      res.status(404).json({ message: "Arquivo de comprovante não encontrado no servidor." });
      return;
    }

    const safeDownloadName = path.basename(transaction.receiptName || filename).replace(/["\r\n]/g, "");
    res.download(resolvedFilePath, safeDownloadName);
  } catch (error) {
    console.error("Erro ao baixar arquivo de comprovante:", error);
    res.status(500).json({ message: "Erro ao baixar comprovante." });
  }
}