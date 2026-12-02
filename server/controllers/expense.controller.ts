import type { NextFunction, Request, Response } from 'express';
import { requirePrisma } from '../config/database';
import {
  createExpenseTx,
  createRecurringExpenseTx,
  deleteOrCancelExpenseTx,
  deleteRecurringExpenseTx,
  listExpensesData,
  payRecurringExpenseTx,
  reverseRecurringPaymentTx,
  updateExpenseTx,
  updateRecurringExpenseTx,
} from '../services/expense.service';
import { runWithIdempotency } from '../utils/idempotency';
import { idParamSchema } from '../validators/common.validator';
import {
  createExpenseSchema,
  createRecurringExpenseSchema,
  deleteExpenseBodySchema,
  listExpensesQuerySchema,
  payRecurringExpenseSchema,
  updateExpenseSchema,
  updateRecurringExpenseSchema,
} from '../validators/expense.validator';

function extractIdempotencyKey(req: Request, bodyKey?: string | null): string | undefined {
  const headerKey = req.header('idempotency-key')?.trim();
  if (headerKey) return headerKey;
  return bodyKey?.trim() || undefined;
}

export async function listExpensesController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listExpensesQuerySchema.parse(req.query);
    const prisma = requirePrisma();
    const data = await listExpensesData(prisma, query);
    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function createExpenseController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = createExpenseSchema.parse(req.body);
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req, body.idempotencyKey);

    const expense = await runWithIdempotency('expense:create', idempotencyKey, () =>
      prisma.$transaction((tx) =>
        createExpenseTx(tx, {
          transactionDate: body.transactionDate,
          title: body.title,
          categoryId: body.categoryId,
          categoryName: body.categoryName,
          walletId: body.walletId,
          amount: body.amount,
          notes: body.notes,
        })
      )
    );

    res.status(201).json({
      success: true,
      data: { expense },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateExpenseController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = updateExpenseSchema.parse(req.body);
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req);

    const expense = await runWithIdempotency(`expense:update:${id}`, idempotencyKey, () =>
      prisma.$transaction((tx) =>
        updateExpenseTx(tx, id, {
          transactionDate: body.transactionDate,
          title: body.title,
          categoryId: body.categoryId,
          categoryName: body.categoryName,
          walletId: body.walletId,
          amount: body.amount,
          notes: body.notes,
        })
      )
    );

    res.status(200).json({
      success: true,
      data: { expense },
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteExpenseController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = deleteExpenseBodySchema.parse(req.body ?? {});
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req);

    const result = await runWithIdempotency(`expense:delete:${id}`, idempotencyKey, () =>
      prisma.$transaction((tx) => deleteOrCancelExpenseTx(tx, id, body.reason))
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

// ============================================================================
// RECURRING EXPENSES CONTROLLERS
// ============================================================================

export async function createRecurringExpenseController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = createRecurringExpenseSchema.parse(req.body);
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req, body.idempotencyKey);

    const recurringExpense = await runWithIdempotency('recurring:create', idempotencyKey, () =>
      prisma.$transaction((tx) =>
        createRecurringExpenseTx(tx, {
          title: body.title,
          categoryId: body.categoryId,
          categoryName: body.categoryName,
          defaultWalletId: body.defaultWalletId,
          amount: body.amount,
          startDate: body.startDate,
          nextDueDate: body.nextDueDate,
          period: body.period,
          notes: body.notes,
        })
      )
    );

    res.status(201).json({
      success: true,
      data: { recurringExpense },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateRecurringExpenseController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = updateRecurringExpenseSchema.parse(req.body);
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req);

    const recurringExpense = await runWithIdempotency(
      `recurring:update:${id}`,
      idempotencyKey,
      () =>
        prisma.$transaction((tx) =>
          updateRecurringExpenseTx(tx, id, {
            title: body.title,
            categoryId: body.categoryId,
            categoryName: body.categoryName,
            defaultWalletId: body.defaultWalletId,
            amount: body.amount,
            startDate: body.startDate,
            nextDueDate: body.nextDueDate,
            period: body.period,
            notes: body.notes,
          })
        )
    );

    res.status(200).json({
      success: true,
      data: { recurringExpense },
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteRecurringExpenseController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req);

    const result = await runWithIdempotency(`recurring:delete:${id}`, idempotencyKey, () =>
      prisma.$transaction((tx) => deleteRecurringExpenseTx(tx, id))
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function payRecurringExpenseController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = payRecurringExpenseSchema.parse(req.body);
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req, body.idempotencyKey);

    const result = await runWithIdempotency(`recurring:pay:${id}`, idempotencyKey, () =>
      prisma.$transaction((tx) =>
        payRecurringExpenseTx(tx, id, {
          walletId: body.walletId,
          paidAt: body.paidAt,
          amount: body.amount,
          notes: body.notes,
        })
      )
    );

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteRecurringPaymentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = deleteExpenseBodySchema.parse(req.body ?? {});
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req);

    const result = await runWithIdempotency(
      `recurring:payment:delete:${id}`,
      idempotencyKey,
      () => prisma.$transaction((tx) => reverseRecurringPaymentTx(tx, id, body.reason))
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
