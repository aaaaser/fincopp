import type { NextFunction, Request, Response } from 'express';
import { withPrismaOrMock } from '../config/database';
import { inMemoryDb } from '../mock/inMemoryDb';
import {
  addSavingsContributionTx,
  archiveOrDeleteSavingsGoalTx,
  cancelSavingsContributionTx,
  createSavingsGoalTx,
  editSavingsContributionTx,
  getSavingsGoalDetail,
  listSavingsGoalsData,
  markSavingsGoalPurchasedTx,
  restoreSavingsGoalTx,
  updateSavingsGoalStatusTx,
  updateSavingsGoalTx,
} from '../services/savings.service';
import { centsToDecimalString } from '../utils/decimal';
import { idParamSchema } from '../validators/common.validator';
import {
  contributionBodySchema,
  contributionIdParamSchema,
  createSavingsGoalSchema,
  deleteReasonBodySchema,
  listSavingsGoalsQuerySchema,
  purchaseGoalSchema,
  updateSavingsGoalSchema,
  updateSavingsGoalStatusSchema,
} from '../validators/savings.validator';

export async function listSavingsGoalsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listSavingsGoalsQuerySchema.parse(req.query);
    const goals = await withPrismaOrMock(
      (prisma) =>
        listSavingsGoalsData(prisma, {
          includeArchived: query.includeArchived,
        }),
      () => inMemoryDb.listSavingsGoals(query.includeArchived)
    );
    res.status(200).json({
      success: true,
      data: { goals },
    });
  } catch (error) {
    next(error);
  }
}

export async function getSavingsGoalDetailController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const goal = await withPrismaOrMock(
      (prisma) => getSavingsGoalDetail(prisma, id),
      () => inMemoryDb.getSavingsGoalDetail(id)
    );
    res.status(200).json({
      success: true,
      data: { goal },
    });
  } catch (error) {
    next(error);
  }
}

export async function createSavingsGoalController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = createSavingsGoalSchema.parse(req.body);
    const input = {
      name: body.name,
      imageUrl: body.imageUrl,
      category: body.category,
      description: body.description,
      targetAmount: body.targetAmount,
      startDate: new Date(body.startDate),
      targetDate: body.targetDate ? new Date(body.targetDate) : null,
      priority: body.priority,
      notes: body.notes,
      status: body.status,
      linkedWalletIds: body.linkedWalletIds,
    };
    const goal = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => createSavingsGoalTx(tx, input)),
      () => inMemoryDb.createSavingsGoal(input)
    );
    res.status(201).json({
      success: true,
      data: { goal },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateSavingsGoalController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = updateSavingsGoalSchema.parse(req.body);
    const mapped = {
      name: body.name,
      imageUrl: body.imageUrl,
      category: body.category,
      description: body.description,
      targetAmount: body.targetAmount,
      startDate: body.startDate ? new Date(body.startDate) : undefined,
      targetDate:
        body.targetDate === undefined
          ? undefined
          : body.targetDate
            ? new Date(body.targetDate)
            : null,
      priority: body.priority,
      notes: body.notes,
      status: body.status,
      linkedWalletIds: body.linkedWalletIds,
    };

    const goal = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => updateSavingsGoalTx(tx, id, mapped)),
      () => inMemoryDb.updateSavingsGoal(id, mapped)
    );
    res.status(200).json({
      success: true,
      data: { goal },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateSavingsGoalStatusController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = updateSavingsGoalStatusSchema.parse(req.body);
    const goal = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => updateSavingsGoalStatusTx(tx, id, body.status)),
      () => inMemoryDb.updateSavingsGoalStatus(id, body.status)
    );
    res.status(200).json({
      success: true,
      data: { goal },
    });
  } catch (error) {
    next(error);
  }
}

export async function addSavingsContributionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = contributionBodySchema.parse(req.body);
    const input = {
      goalId: id,
      walletId: body.walletId,
      amount: body.amount,
      contributionDate: new Date(body.contributionDate),
      note: body.note ?? undefined,
    };
    const contribution = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => addSavingsContributionTx(tx, input)),
      () => inMemoryDb.addSavingsContribution(input)
    );
    res.status(201).json({
      success: true,
      data: { contribution },
    });
  } catch (error) {
    next(error);
  }
}

export async function editSavingsContributionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { contributionId } = contributionIdParamSchema.parse(req.params);
    const body = contributionBodySchema.parse(req.body);
    const input = {
      walletId: body.walletId,
      amount: body.amount,
      contributionDate: new Date(body.contributionDate),
      note: body.note ?? undefined,
    };
    const contribution = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => editSavingsContributionTx(tx, contributionId, input)),
      () => inMemoryDb.editSavingsContribution(contributionId, input)
    );
    res.status(200).json({
      success: true,
      data: { contribution },
    });
  } catch (error) {
    next(error);
  }
}

export async function cancelSavingsContributionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { contributionId } = contributionIdParamSchema.parse(req.params);
    const contribution = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => cancelSavingsContributionTx(tx, contributionId)),
      () => inMemoryDb.cancelSavingsContribution(contributionId)
    );
    res.status(200).json({
      success: true,
      data: { contribution },
    });
  } catch (error) {
    next(error);
  }
}

export async function purchaseSavingsGoalController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const body = purchaseGoalSchema.parse(req.body);
    const data = await withPrismaOrMock(
      async (prisma) => {
        const result = await prisma.$transaction((tx) =>
          markSavingsGoalPurchasedTx(tx, {
            goalId: id,
            title: body.title,
            expenseCategoryId: body.expenseCategoryId,
            purchaseDate: new Date(body.purchaseDate),
            actualAmount: body.actualAmount,
            paymentMode: body.paymentMode,
            singleWalletId: body.singleWalletId,
            topUpWalletId: body.topUpWalletId,
            notes: body.notes ?? undefined,
          })
        );
        return {
          goal: result.goal,
          releasedSurplus: centsToDecimalString(result.releasedSurplusCents),
        };
      },
      () =>
        inMemoryDb.purchaseSavingsGoal({
          goalId: id,
          title: body.title,
          purchaseDate: new Date(body.purchaseDate),
          actualAmount: body.actualAmount,
          paymentMode: body.paymentMode,
          singleWalletId: body.singleWalletId,
          topUpWalletId: body.topUpWalletId,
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

export async function deleteSavingsGoalController(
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
    const { reason } = deleteReasonBodySchema.parse({ reason: rawReason });

    const data = await withPrismaOrMock(
      async (prisma) => {
        const result = await prisma.$transaction((tx) =>
          archiveOrDeleteSavingsGoalTx(tx, { goalId: id, reason })
        );
        return {
          mode: result.mode,
          deletedId: id,
          releasedAmount: centsToDecimalString(result.releasedCents),
          message:
            result.mode === 'PERMANENT_DELETE'
              ? 'Target tabungan dihapus permanen dari database.'
              : 'Target tabungan diarsipkan dan alokasi dana aktif telah dilepaskan.',
        };
      },
      () => {
        const result = inMemoryDb.deleteOrArchiveSavingsGoal(id, reason);
        return {
          mode: result.mode,
          deletedId: id,
          releasedAmount: result.releasedAmount,
          message:
            result.mode === 'PERMANENT_DELETE'
              ? 'Target tabungan dihapus permanen.'
              : 'Target tabungan diarsipkan dan alokasi dana aktif telah dilepaskan.',
        };
      }
    );

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function restoreSavingsGoalController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = idParamSchema.parse(req.params);
    const restored = await withPrismaOrMock(
      (prisma) => prisma.$transaction((tx) => restoreSavingsGoalTx(tx, { goalId: id })),
      () => inMemoryDb.restoreSavingsGoal(id)
    );
    res.status(200).json({
      success: true,
      data: { goal: restored },
    });
  } catch (error) {
    next(error);
  }
}
