import type { NextFunction, Request, Response } from 'express';
import { requirePrisma } from '../config/database';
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
    const prisma = requirePrisma();
    const [wallets, expenseCategories] = await Promise.all([
      listWalletsWithAllocations(prisma),
      listNonRecurringExpenseCategories(prisma),
    ]);
    res.status(200).json({
      success: true,
      data: {
        wallets,
        expenseCategories,
      },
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
    const prisma = requirePrisma();
    const categories = await listNonRecurringExpenseCategories(prisma);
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
    const prisma = requirePrisma();
    const created = await prisma.$transaction((tx) => createWalletTx(tx, payload));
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
    const prisma = requirePrisma();
    const updated = await prisma.$transaction((tx) => updateWalletTx(tx, id, payload));
    res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}
