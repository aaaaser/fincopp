import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { requirePrisma } from '../config/database';
import {
  createIncomeTx,
  deleteOrCancelIncomeTx,
  listIncomesData,
  updateIncomeTx,
} from '../services/income.service';
import { runWithIdempotency } from '../utils/idempotency';
import { idParamSchema } from '../validators/common.validator';
import {
  createIncomeSchema,
  deleteIncomeBodySchema,
  listIncomesQuerySchema,
  updateIncomeSchema,
} from '../validators/income.validator';

function extractIdempotencyKey(req: Request, bodyKey?: string | null): string | undefined {
  const headerKey = req.header('idempotency-key')?.trim();
  if (headerKey) return headerKey;
  return bodyKey?.trim() || undefined;
}

function logIncomeValidationDebug(action: 'create' | 'update', req: Request, err: unknown): void {
  if (!(err instanceof ZodError)) return;
  const rawBody =
    req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : null;
  const presentFields = rawBody ? Object.keys(rawBody) : [];
  const undefinedFields = rawBody
    ? Object.entries(rawBody)
        .filter(([, val]) => val === undefined)
        .map(([key]) => key)
    : [];
  const invalidPaths = err.issues.map((issue) => issue.path.join('.') || '(root)');
  console.warn('[FINCOP][income-debug] Validasi payload gagal:', {
    action,
    contentType: req.header('content-type') ?? '(none)',
    hasBodyObject: Boolean(rawBody),
    presentFields,
    undefinedFields,
    invalidPaths,
  });
}

export async function listIncomesController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listIncomesQuerySchema.parse(req.query);
    const prisma = requirePrisma();
    const data = await listIncomesData(prisma, query);
    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function createIncomeController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = createIncomeSchema.parse(req.body);
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req, body.idempotencyKey);

    const income = await runWithIdempotency('income:create', idempotencyKey, () =>
      prisma.$transaction((tx) =>
        createIncomeTx(tx, {
          transactionDate: body.transactionDate,
          title: body.title,
          categoryId: body.categoryId,
          categoryName: body.categoryName,
          walletId: body.walletId,
          amount: body.amount,
          source: body.source,
          notes: body.notes,
        })
      )
    );

    res.status(201).json({
      success: true,
      data: { income },
    });
  } catch (error) {
    logIncomeValidationDebug('create', req, error);
    next(error);
  }
}

export async function updateIncomeController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = updateIncomeSchema.parse(req.body);
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req);

    const income = await runWithIdempotency(`income:update:${id}`, idempotencyKey, () =>
      prisma.$transaction((tx) =>
        updateIncomeTx(tx, id, {
          transactionDate: body.transactionDate,
          title: body.title,
          categoryId: body.categoryId,
          categoryName: body.categoryName,
          walletId: body.walletId,
          amount: body.amount,
          source: body.source,
          notes: body.notes,
        })
      )
    );

    res.status(200).json({
      success: true,
      data: { income },
    });
  } catch (error) {
    logIncomeValidationDebug('update', req, error);
    next(error);
  }
}

export async function deleteIncomeController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = deleteIncomeBodySchema.parse(req.body ?? {});
    const prisma = requirePrisma();
    const idempotencyKey = extractIdempotencyKey(req);

    const result = await runWithIdempotency(`income:delete:${id}`, idempotencyKey, () =>
      prisma.$transaction((tx) => deleteOrCancelIncomeTx(tx, id, body.reason))
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
