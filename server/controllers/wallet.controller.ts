import type { NextFunction, Request, Response } from 'express';
import { withPrismaOrMock } from '../config/database';
import { inMemoryDb } from '../mock/inMemoryDb';
import {
  createWalletTx,
  listNonRecurringExpenseCategories,
  listWalletsWithAllocations,
  updateWalletTx,
} from '../services/wallet.service';
import { idParamSchema } from '../validators/common.validator';
import { createWalletSchema, updateWalletSchema } from '../validators/wallet.validator';

export async function listWalletsController(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await withPrismaOrMock(
      async (prisma) => {
        const [wallets, expenseCategories] = await Promise.all([
          listWalletsWithAllocations(prisma),
          listNonRecurringExpenseCategories(prisma),
        ]);
        return { wallets, expenseCategories };
      },
      () => ({
        wallets: inMemoryDb.listWalletsWithAllocations(),
        expenseCategories: inMemoryDb.listExpenseCategories(),
      })
    );
    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function listExpenseCategoriesController(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const categories = await withPrismaOrMock(
      (prisma) => listNonRecurringExpenseCategories(prisma),
      () => inMemoryDb.listExpenseCategories()
    );
    res.status(200).json({
      success: true,
      data: categories,
    });
  } catch (error) {
    next(error);
  }
}

export async function createWalletController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = createWalletSchema.parse(req.body);
    const created = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => createWalletTx(tx, payload)),
      () => inMemoryDb.createWallet(payload)
    );
    res.status(201).json({
      success: true,
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateWalletController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const payload = updateWalletSchema.parse(req.body);
    const updated = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => updateWalletTx(tx, id, payload)),
      () => inMemoryDb.updateWallet(id, payload)
    );
    res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}
