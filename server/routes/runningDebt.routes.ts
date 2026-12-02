import { Router } from 'express';
import {
  addRunningDebtChargeController,
  addRunningDebtPaymentController,
  createRunningDebtAccountController,
  deleteOrArchiveRunningDebtAccountController,
  getRunningDebtDetailController,
  getRunningDebtsSummaryController,
  listRunningDebtsController,
  restoreRunningDebtAccountController,
  reverseRunningDebtEntryController,
  updateRunningDebtAccountController,
} from '../controllers/runningDebt.controller';

const router = Router();

router.get('/running-debts', listRunningDebtsController);
router.get('/running-debts/summary', getRunningDebtsSummaryController);
router.post('/running-debts', createRunningDebtAccountController);
router.post('/running-debts/entries/:entryId/reverse', reverseRunningDebtEntryController);
router.get('/running-debts/:id', getRunningDebtDetailController);
router.patch('/running-debts/:id', updateRunningDebtAccountController);
router.delete('/running-debts/:id', deleteOrArchiveRunningDebtAccountController);
router.post('/running-debts/:id/restore', restoreRunningDebtAccountController);
router.post('/running-debts/:id/charges', addRunningDebtChargeController);
router.post('/running-debts/:id/payments', addRunningDebtPaymentController);

export default router;
