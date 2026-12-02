import type { NextFunction, Request, Response } from 'express';
import { withPrismaOrMock } from '../config/database';
import { inMemoryDb } from '../mock/inMemoryDb';
import {
  addRunningDebtChargeTx,
  addRunningDebtPaymentTx,
  archiveOrDeleteRunningDebtAccountTx,
  computeRunningDebtDashboardSummary,
  createRunningDebtAccountTx,
  getRunningDebtDetailData,
  listRunningDebtsData,
  restoreRunningDebtAccountTx,
  reverseRunningDebtEntryTx,
  updateRunningDebtAccountTx,
} from '../services/runningDebt.service';
import { idParamSchema } from '../validators/common.validator';
import {
  addRunningDebtChargeSchema,
  addRunningDebtPaymentSchema,
  createRunningDebtAccountSchema,
  listRunningDebtsQuerySchema,
  runningDebtDetailQuerySchema,
  runningDebtEntryIdParamSchema,
  runningDebtReasonBodySchema,
  updateRunningDebtAccountSchema,
} from '../validators/runningDebt.validator';

export async function listRunningDebtsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listRunningDebtsQuerySchema.parse(req.query);
    const data = await withPrismaOrMock(
      (prisma) =>
        listRunningDebtsData(prisma, {
          includeArchived: query.includeArchived,
          month: query.month,
        }),
      () =>
        inMemoryDb.listRunningDebts({
          includeArchived: query.includeArchived,
          month: query.month,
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

export async function getRunningDebtsSummaryController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listRunningDebtsQuerySchema.parse(req.query);
    const summary = await withPrismaOrMock(
      async (prisma) => {
        const accounts = await prisma.runningDebtAccount.findMany({
          where: { isDeleted: false },
          include: {
            entries: {
              select: {
                entryType: true,
                status: true,
                transactionDate: true,
                amount: true,
              },
            },
          },
        });
        return computeRunningDebtDashboardSummary(accounts, query.month);
      },
      () => inMemoryDb.getRunningDebtsSummary(query.month)
    );
    res.status(200).json({
      success: true,
      data: { summary },
    });
  } catch (error) {
    next(error);
  }
}

export async function getRunningDebtDetailController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const query = runningDebtDetailQuerySchema.parse(req.query);
    const data = await withPrismaOrMock(
      (prisma) =>
        getRunningDebtDetailData(prisma, id, {
          startDate: query.startDate ? new Date(query.startDate) : undefined,
          endDate: query.endDate ? new Date(query.endDate) : undefined,
        }),
      () => inMemoryDb.getRunningDebtDetail(id)
    );
    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function createRunningDebtAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = createRunningDebtAccountSchema.parse(req.body);
    const input = {
      storeName: body.storeName,
      ownerName: body.ownerName,
      phoneNumber: body.phoneNumber,
      address: body.address,
      initialBalance: body.initialBalance,
      startDate: new Date(body.startDate),
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      notes: body.notes,
    };
    const account = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => createRunningDebtAccountTx(tx, input)),
      () => inMemoryDb.createRunningDebtAccount(input)
    );
    res.status(201).json({
      success: true,
      data: { account },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateRunningDebtAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = updateRunningDebtAccountSchema.parse(req.body);
    const mapped = {
      accountId: id,
      storeName: body.storeName,
      ownerName: body.ownerName,
      phoneNumber: body.phoneNumber,
      address: body.address,
      initialBalance: body.initialBalance,
      startDate: body.startDate ? new Date(body.startDate) : undefined,
      dueDate:
        body.dueDate === undefined
          ? undefined
          : body.dueDate === null
            ? null
            : new Date(body.dueDate),
      notes: body.notes,
    };

    const account = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => updateRunningDebtAccountTx(tx, mapped)),
      () => inMemoryDb.updateRunningDebtAccount(mapped)
    );
    res.status(200).json({
      success: true,
      data: { account },
    });
  } catch (error) {
    next(error);
  }
}

export async function addRunningDebtChargeController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = addRunningDebtChargeSchema.parse(req.body);
    const input = {
      accountId: id,
      transactionDate: new Date(body.transactionDate),
      description: body.description,
      amount: body.amount,
      notes: body.notes,
      idempotencyKey: body.idempotencyKey,
    };
    const result = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => addRunningDebtChargeTx(tx, input)),
      () => inMemoryDb.addRunningDebtCharge(input)
    );
    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function addRunningDebtPaymentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = addRunningDebtPaymentSchema.parse(req.body);
    const input = {
      accountId: id,
      transactionDate: new Date(body.transactionDate),
      amount: body.amount,
      walletId: body.walletId,
      notes: body.notes,
      idempotencyKey: body.idempotencyKey,
    };
    const result = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => addRunningDebtPaymentTx(tx, input)),
      () => inMemoryDb.addRunningDebtPayment(input)
    );
    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function reverseRunningDebtEntryController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { entryId } = runningDebtEntryIdParamSchema.parse(req.params);
    const { reason } = runningDebtReasonBodySchema.parse(req.body);
    const result = await withPrismaOrMock(
      (prisma) =>
        prisma.$transaction((tx) =>
          reverseRunningDebtEntryTx(tx, {
            entryId,
            reason,
          })
        ),
      () => inMemoryDb.reverseRunningDebtEntry({ entryId, reason })
    );
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteOrArchiveRunningDebtAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const rawReason =
      typeof req.body?.reason === 'string'
        ? req.body.reason
        : typeof req.query?.reason === 'string'
          ? req.query.reason
          : '';
    const { reason } = runningDebtReasonBodySchema.parse({ reason: rawReason });
    const result = await withPrismaOrMock(
      (prisma) =>
        prisma.$transaction((tx) =>
          archiveOrDeleteRunningDebtAccountTx(tx, { accountId: id, reason })
        ),
      () => inMemoryDb.deleteOrArchiveRunningDebtAccount({ accountId: id, reason })
    );
    res.status(200).json({
      success: true,
      data: {
        mode: result.mode,
        deletedId: id,
        message:
          result.mode === 'PERMANENT_DELETE'
            ? 'Akun warung dihapus permanen dari database.'
            : 'Akun warung diarsipkan (soft delete); seluruh riwayat transaksi dan buku kas tetap terjaga.',
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function restoreRunningDebtAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const account = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => restoreRunningDebtAccountTx(tx, { accountId: id })),
      () => inMemoryDb.restoreRunningDebtAccount(id)
    );
    res.status(200).json({
      success: true,
      data: { account },
    });
  } catch (error) {
    next(error);
  }
}
