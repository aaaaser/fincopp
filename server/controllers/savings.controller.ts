import type { NextFunction, Request, Response } from 'express';
import { requirePrisma } from '../config/database';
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
    const prisma = requirePrisma();
    const goals = await listSavingsGoalsData(prisma, {
      includeArchived: query.includeArchived,
    });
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
    const prisma = requirePrisma();
    const goal = await getSavingsGoalDetail(prisma, id);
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
    const prisma = requirePrisma();
    const goal = await prisma.$transaction((tx) =>
      createSavingsGoalTx(tx, {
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
      })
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
    const prisma = requirePrisma();
    const goal = await prisma.$transaction((tx) =>
      updateSavingsGoalTx(tx, id, {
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
      })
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
    const prisma = requirePrisma();
    const goal = await prisma.$transaction((tx) =>
      updateSavingsGoalStatusTx(tx, id, body.status)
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
    const prisma = requirePrisma();
    const contribution = await prisma.$transaction((tx) =>
      addSavingsContributionTx(tx, {
        goalId: id,
        walletId: body.walletId,
        amount: body.amount,
        contributionDate: new Date(body.contributionDate),
        note: body.note ?? undefined,
      })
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
    const prisma = requirePrisma();
    const contribution = await prisma.$transaction((tx) =>
      editSavingsContributionTx(tx, contributionId, {
        walletId: body.walletId,
        amount: body.amount,
        contributionDate: new Date(body.contributionDate),
        note: body.note ?? undefined,
      })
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
    const prisma = requirePrisma();
    const contribution = await prisma.$transaction((tx) =>
      cancelSavingsContributionTx(tx, contributionId)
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
    const prisma = requirePrisma();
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
    res.status(200).json({
      success: true,
      data: {
        goal: result.goal,
        releasedSurplus: centsToDecimalString(result.releasedSurplusCents),
      },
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
    const prisma = requirePrisma();

    const result = await prisma.$transaction((tx) =>
      archiveOrDeleteSavingsGoalTx(tx, { goalId: id, reason })
    );

    res.status(200).json({
      success: true,
      data: {
        mode: result.mode,
        deletedId: id,
        releasedAmount: centsToDecimalString(result.releasedCents),
        message:
          result.mode === 'PERMANENT_DELETE'
            ? 'Target tabungan dihapus permanen dari database.'
            : 'Target tabungan diarsipkan dan alokasi dana aktif telah dilepaskan.',
      },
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
    const prisma = requirePrisma();
    const restored = await prisma.$transaction((tx) =>
      restoreSavingsGoalTx(tx, { goalId: id })
    );
    res.status(200).json({
      success: true,
      data: { goal: restored },
    });
  } catch (error) {
    next(error);
  }
}
