import { DebtType } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { withPrismaOrMock } from '../config/database';
import { inMemoryDb } from '../mock/inMemoryDb';
import {
  addDebtPaymentTx,
  archiveOrDeleteDebtTx,
  createDebtTx,
  listDebtsData,
  restoreDebtTx,
  reverseDebtPaymentTx,
} from '../services/debt.service';
import { idParamSchema } from '../validators/common.validator';
import {
  addDebtPaymentSchema,
  createDebtSchema,
  debtReasonBodySchema,
  listDebtsQuerySchema,
  paymentIdParamSchema,
} from '../validators/debt.validator';

export function makeListDebtsController(forcedType?: DebtType) {
  return async function listDebtsController(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const query = listDebtsQuerySchema.parse(req.query);
      const effectiveType =
        forcedType ?? (query.type === 'ALL' ? undefined : query.type);
      const data = await withPrismaOrMock(
        (prisma) =>
          listDebtsData(prisma, {
            type: effectiveType,
            includeArchived: query.includeArchived,
          }),
        () =>
          inMemoryDb.listDebts({
            type: effectiveType,
            includeArchived: query.includeArchived,
          })
      );
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  };
}

export function makeCreateDebtController(forcedType?: DebtType) {
  return async function createDebtController(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const body = createDebtSchema.parse(req.body);
      const effectiveType = forcedType ?? body.type ?? DebtType.DEBT;
      const input = {
        type: effectiveType,
        partyName: body.partyName,
        initialAmount: body.initialAmount,
        loanDate: new Date(body.loanDate),
        dueDate: new Date(body.dueDate),
        walletId: body.walletId,
        affectsCashNow: body.affectsCashNow,
        notes: body.notes,
      };
      const debt = await withPrismaOrMock(
        (prisma) => prisma.$transaction((tx) => createDebtTx(tx, input)),
        () => inMemoryDb.createDebt(input)
      );
      res.status(201).json({
        success: true,
        data: { debt },
      });
    } catch (error) {
      next(error);
    }
  };
}

export function makeDeleteDebtController(expectedType?: DebtType) {
  return async function deleteDebtController(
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
      const { reason } = debtReasonBodySchema.parse({ reason: rawReason });

      const result = await withPrismaOrMock(
        (prisma) =>
          prisma.$transaction((tx) =>
            archiveOrDeleteDebtTx(tx, { debtId: id, reason, expectedType })
          ),
        () => inMemoryDb.deleteOrArchiveDebt({ debtId: id, reason, expectedType })
      );

      res.status(200).json({
        success: true,
        data: {
          mode: result.mode,
          deletedId: id,
          message:
            result.mode === 'PERMANENT_DELETE'
              ? 'Catatan utang/piutang dihapus permanen dari database.'
              : 'Catatan utang/piutang diarsipkan (soft delete); riwayat cicilan dan cash_transactions tetap utuh.',
        },
      });
    } catch (error) {
      next(error);
    }
  };
}

export function makeRestoreDebtController(expectedType?: DebtType) {
  return async function restoreDebtController(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = idParamSchema.parse(req.params);
      const restored = await withPrismaOrMock(
        (prisma) => prisma.$transaction((tx) => restoreDebtTx(tx, { debtId: id, expectedType })),
        () => inMemoryDb.restoreDebt({ debtId: id, expectedType })
      );
      res.status(200).json({
        success: true,
        data: { debt: restored },
      });
    } catch (error) {
      next(error);
    }
  };
}

export function makeAddDebtPaymentController(expectedType?: DebtType) {
  return async function addDebtPaymentController(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { id } = idParamSchema.parse(req.params);
      const body = addDebtPaymentSchema.parse(req.body);
      const input = {
        debtId: id,
        paymentDate: new Date(body.date),
        amount: body.amount,
        walletId: body.walletId,
        notes: body.notes,
        expectedType,
      };
      const result = await withPrismaOrMock(
        (prisma) => prisma.$transaction((tx) => addDebtPaymentTx(tx, input)),
        () => inMemoryDb.addDebtPayment(input)
      );
      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };
}

export function makeReverseDebtPaymentController(expectedType?: DebtType) {
  return async function reverseDebtPaymentController(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { paymentId } = paymentIdParamSchema.parse(req.params);
      const { reason } = debtReasonBodySchema.parse(req.body);
      const result = await withPrismaOrMock(
        (prisma) =>
          prisma.$transaction((tx) =>
            reverseDebtPaymentTx(tx, {
              paymentId,
              reason,
              expectedType,
            })
          ),
        () => inMemoryDb.reverseDebtPayment({ paymentId, reason, expectedType })
      );
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };
}
