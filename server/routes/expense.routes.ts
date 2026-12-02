import { Router } from 'express';
import {
  createExpenseController,
  createRecurringExpenseController,
  deleteExpenseController,
  deleteRecurringExpenseController,
  deleteRecurringPaymentController,
  listExpensesController,
  payRecurringExpenseController,
  updateExpenseController,
  updateRecurringExpenseController,
} from '../controllers/expense.controller';

const router = Router();

router.get('/expenses', listExpensesController);
router.post('/expenses', createExpenseController);
router.patch('/expenses/:id', updateExpenseController);
router.delete('/expenses/:id', deleteExpenseController);

router.post('/expenses/recurring', createRecurringExpenseController);
router.patch('/expenses/recurring/:id', updateRecurringExpenseController);
router.delete('/expenses/recurring/:id', deleteRecurringExpenseController);
router.post('/expenses/recurring/:id/pay', payRecurringExpenseController);
router.delete('/expenses/recurring/payments/:id', deleteRecurringPaymentController);

export default router;
