import { Router } from "express";
import {
  getTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  downloadTransactionReceipt,
  downloadReceiptByFilename,
} from "../controllers/transactions.controller";
import { authMiddleware } from "../middlewares/auth";
import { uploadReceipt } from "../middlewares/upload";

const router = Router();

router.use(authMiddleware);

router.get("/", getTransactions);
router.get("/receipt-file/:filename", downloadReceiptByFilename);
router.get("/:id/receipt", downloadTransactionReceipt);
router.post("/", uploadReceipt.single("receipt"), createTransaction);
router.put("/:id", uploadReceipt.single("receipt"), updateTransaction);
router.delete("/:id", deleteTransaction);

export default router;