import cors from 'cors';
import express from 'express';
import debtRoutes from './routes/debt.routes';
import expenseRoutes from './routes/expense.routes';
import healthRoutes from './routes/health.routes';
import incomeRoutes from './routes/income.routes';
import ledgerRoutes from './routes/ledger.routes';
import runningDebtRoutes from './routes/runningDebt.routes';
import savingsRoutes from './routes/savings.routes';
import walletRoutes from './routes/wallet.routes';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

export function createApiRouter(): express.Router {
  const apiRouter = express.Router();
  apiRouter.use(healthRoutes);
  apiRouter.use(ledgerRoutes);
  apiRouter.use(walletRoutes);
  apiRouter.use(incomeRoutes);
  apiRouter.use(expenseRoutes);
  apiRouter.use(savingsRoutes);
  apiRouter.use(debtRoutes);
  apiRouter.use(runningDebtRoutes);
  apiRouter.use(notFoundHandler);
  return apiRouter;
}

export function createExpressApp(): express.Express {
  const app = express();

  app.use(
    cors({
      origin: ['http://127.0.0.1:3000', 'http://localhost:3000'],
      credentials: false,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/api', createApiRouter());
  app.use(errorHandler);

  return app;
}
