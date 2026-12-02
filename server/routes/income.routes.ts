import { Router } from 'express';
import {
  createIncomeController,
  deleteIncomeController,
  listIncomesController,
  updateIncomeController,
} from '../controllers/income.controller';

const router = Router();

router.get('/incomes', listIncomesController);
router.post('/incomes', createIncomeController);
router.patch('/incomes/:id', updateIncomeController);
router.delete('/incomes/:id', deleteIncomeController);

export default router;
