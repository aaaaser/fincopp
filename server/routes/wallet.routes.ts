import { Router } from 'express';
import {
  createWalletController,
  listExpenseCategoriesController,
  listWalletsController,
  updateWalletController,
} from '../controllers/wallet.controller';

const router = Router();

router.get('/wallets', listWalletsController);
router.post('/wallets', createWalletController);
router.patch('/wallets/:id', updateWalletController);
router.get('/wallets/expense-categories', listExpenseCategoriesController);

export default router;
