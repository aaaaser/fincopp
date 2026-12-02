import { z } from 'zod';
import { isoDateSchema, moneyDecimalSchema } from './common.validator';

export const nonNegativeMoneyDecimalSchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val), {
    message: 'Nominal harus berupa angka non-negatif maksimal 2 angka di belakang koma.',
  })
  .refine((val) => Number(val) >= 0, {
    message: 'Nominal tidak boleh negatif.',
  });

export const listRunningDebtsQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'Format bulan harus YYYY-MM.')
    .optional(),
});

export const runningDebtDetailQuerySchema = z.object({
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
});

export const createRunningDebtAccountSchema = z.object({
  storeName: z.string().trim().min(2, 'Nama warung minimal 2 karakter.').max(150),
  ownerName: z.string().trim().max(150).optional().nullable(),
  phoneNumber: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(1000).optional().nullable(),
  initialBalance: nonNegativeMoneyDecimalSchema.optional().default('0.00'),
  startDate: isoDateSchema,
  dueDate: isoDateSchema.optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const updateRunningDebtAccountSchema = z.object({
  storeName: z.string().trim().min(2, 'Nama warung minimal 2 karakter.').max(150).optional(),
  ownerName: z.string().trim().max(150).optional().nullable(),
  phoneNumber: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(1000).optional().nullable(),
  initialBalance: nonNegativeMoneyDecimalSchema.optional(),
  startDate: isoDateSchema.optional(),
  dueDate: isoDateSchema.optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const addRunningDebtChargeSchema = z.object({
  transactionDate: isoDateSchema,
  description: z
    .string()
    .trim()
    .min(2, 'Keterangan belanja minimal 2 karakter.')
    .max(255),
  amount: moneyDecimalSchema,
  notes: z.string().trim().max(1000).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(100).optional().nullable(),
});

export const addRunningDebtPaymentSchema = z.object({
  transactionDate: isoDateSchema,
  amount: moneyDecimalSchema,
  walletId: z.coerce.number().int().positive('Dompet pembayaran wajib dipilih.'),
  notes: z.string().trim().max(1000).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(100).optional().nullable(),
});

export const runningDebtEntryIdParamSchema = z.object({
  entryId: z.coerce
    .number()
    .int()
    .positive('ID transaksi utang berjalan harus berupa bilangan bulat positif.'),
});

export const runningDebtReasonBodySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Alasan wajib diisi minimal 3 karakter.')
    .max(500),
});
