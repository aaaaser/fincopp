import { DebtType } from '@prisma/client';
import { Router } from 'express';
import {
  makeAddDebtPaymentController,
  makeCreateDebtController,
  makeDeleteDebtController,
  makeListDebtsController,
  makeRestoreDebtController,
  makeReverseDebtPaymentController,
} from '../controllers/debt.controller';

const router = Router();

// Utang (dan daftar gabungan untuk halaman Utang & Piutang)
router.get('/debts', makeListDebtsController());
router.post('/debts', makeCreateDebtController());
router.post('/debts/payments/:paymentId/reverse', makeReverseDebtPaymentController());
router.delete('/debts/:id', makeDeleteDebtController());
router.post('/debts/:id/restore', makeRestoreDebtController());
router.post('/debts/:id/payments', makeAddDebtPaymentController());

// Endpoint khusus Piutang (Receivables)
router.get('/receivables', makeListDebtsController(DebtType.RECEIVABLE));
router.post('/receivables', makeCreateDebtController(DebtType.RECEIVABLE));
router.post(
  '/receivables/payments/:paymentId/reverse',
  makeReverseDebtPaymentController(DebtType.RECEIVABLE)
);
router.delete('/receivables/:id', makeDeleteDebtController(DebtType.RECEIVABLE));
router.post('/receivables/:id/restore', makeRestoreDebtController(DebtType.RECEIVABLE));
router.post('/receivables/:id/payments', makeAddDebtPaymentController(DebtType.RECEIVABLE));

export default router;
