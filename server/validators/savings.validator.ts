import {
  SavingsGoalCategory,
  SavingsGoalPriority,
  SavingsGoalStatus,
} from '@prisma/client';
import { z } from 'zod';
import { isoDateSchema, moneyDecimalSchema } from './common.validator';

const safeImageUrlSchema = z
  .string()
  .trim()
  .max(2_000_000)
  .refine(
    (val) => {
      if (!val) return true;
      const lower = val.toLowerCase();
      return (
        lower.startsWith('https://') ||
        lower.startsWith('http://') ||
        lower.startsWith('/') ||
        /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(val)
      );
    },
    { message: 'Format URL atau gambar tidak didukung.' }
  )
  .optional()
  .nullable();

const editableSavingsStatusEnum = z.enum([
  SavingsGoalStatus.ACTIVE,
  SavingsGoalStatus.ACHIEVED,
  SavingsGoalStatus.PAUSED,
  SavingsGoalStatus.CANCELLED,
  SavingsGoalStatus.COMPLETED,
  SavingsGoalStatus.PURCHASED,
]);

export const listSavingsGoalsQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const createSavingsGoalSchema = z
  .object({
    name: z.string().trim().min(2, 'Nama target minimal 2 karakter.').max(150),
    imageUrl: safeImageUrlSchema,
    category: z.nativeEnum(SavingsGoalCategory).default(SavingsGoalCategory.LAINNYA),
    description: z.string().trim().max(2000).optional().nullable(),
    targetAmount: moneyDecimalSchema,
    startDate: isoDateSchema,
    targetDate: isoDateSchema.optional().nullable(),
    priority: z.nativeEnum(SavingsGoalPriority).default(SavingsGoalPriority.MEDIUM),
    notes: z.string().trim().max(2000).optional().nullable(),
    status: editableSavingsStatusEnum.default(SavingsGoalStatus.ACTIVE),
    linkedWalletIds: z
      .array(z.coerce.number().int().positive())
      .max(20)
      .optional()
      .default([]),
  })
  .refine(
    (data) => {
      if (!data.targetDate) return true;
      return new Date(data.targetDate).getTime() >= new Date(data.startDate).getTime();
    },
    {
      message: 'Target tanggal tidak boleh sebelum tanggal mulai.',
      path: ['targetDate'],
    }
  );

export const updateSavingsGoalSchema = z.object({
  name: z.string().trim().min(2, 'Nama target minimal 2 karakter.').max(150).optional(),
  imageUrl: safeImageUrlSchema,
  category: z.nativeEnum(SavingsGoalCategory).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  targetAmount: moneyDecimalSchema.optional(),
  startDate: isoDateSchema.optional(),
  targetDate: isoDateSchema.optional().nullable(),
  priority: z.nativeEnum(SavingsGoalPriority).optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
  status: editableSavingsStatusEnum.optional(),
  linkedWalletIds: z.array(z.coerce.number().int().positive()).max(20).optional(),
});

export const updateSavingsGoalStatusSchema = z.object({
  status: editableSavingsStatusEnum,
});

export const contributionBodySchema = z.object({
  walletId: z.coerce.number().int().positive('Dompet sumber wajib dipilih.'),
  amount: moneyDecimalSchema,
  contributionDate: isoDateSchema,
  note: z.string().trim().max(1000).optional().nullable(),
});

export const contributionIdParamSchema = z.object({
  contributionId: z.coerce
    .number()
    .int()
    .positive('ID setoran harus berupa bilangan bulat positif.'),
});

export const purchaseGoalSchema = z.object({
  title: z.string().trim().min(2, 'Nama transaksi pengeluaran minimal 2 karakter.').max(150),
  expenseCategoryId: z.coerce.number().int().positive('Kategori pengeluaran wajib dipilih.'),
  purchaseDate: isoDateSchema,
  actualAmount: moneyDecimalSchema,
  paymentMode: z.enum(['ALLOCATED', 'SINGLE_WALLET']),
  singleWalletId: z.coerce.number().int().positive().optional(),
  topUpWalletId: z.coerce.number().int().positive().optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const deleteReasonBodySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Alasan penghapusan wajib diisi minimal 3 karakter.')
    .max(500),
});
