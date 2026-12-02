import { DebtType } from '@prisma/client';
import { z } from 'zod';
import { isoDateSchema, moneyDecimalSchema } from './common.validator';

export const listDebtsQuerySchema = z.object({
  type: z.enum(['ALL', DebtType.DEBT, DebtType.RECEIVABLE]).optional().default('ALL'),
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const createDebtSchema = z.object({
  type: z.nativeEnum(DebtType).optional(),
  partyName: z.string().trim().min(2, 'Nama pihak minimal 2 karakter.').max(150),
  initialAmount: moneyDecimalSchema,
  loanDate: isoDateSchema,
  dueDate: isoDateSchema,
  walletId: z.coerce.number().int().positive().optional().nullable(),
  affectsCashNow: z.boolean().optional().default(false),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const addDebtPaymentSchema = z.object({
  date: isoDateSchema,
  amount: moneyDecimalSchema,
  walletId: z.coerce.number().int().positive('Dompet wajib dipilih.'),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const paymentIdParamSchema = z.object({
  paymentId: z.coerce
    .number()
    .int()
    .positive('ID pembayaran harus berupa bilangan bulat positif.'),
});

export const debtReasonBodySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Alasan wajib diisi minimal 3 karakter.')
    .max(500),
});
