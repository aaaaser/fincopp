import { RecurringPeriod } from '@prisma/client';
import { z } from 'zod';
import { isoDateSchema, moneyDecimalSchema, requiredString } from './common.validator';

export const listExpensesQuerySchema = z.object({
  kind: z.enum(['ALL', 'TIDAK_RUTIN', 'RUTIN']).optional().default('ALL'),
  search: z.string().trim().max(150).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  walletId: z.coerce.number().int().positive().optional(),
  status: z.enum(['ALL', 'LUNAS', 'BELUM_DIBAYAR', 'TERLAMBAT']).optional().default('ALL'),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  includeCancelled: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const createExpenseSchema = z
  .object({
    transactionDate: isoDateSchema,
    title: requiredString('Nama pengeluaran')
      .trim()
      .min(2, 'Nama pengeluaran minimal 2 karakter.')
      .max(150),
    categoryId: z.coerce.number().int().positive().optional(),
    categoryName: z.string().trim().min(1).max(80).optional(),
    walletId: z.coerce
      .number({ error: 'Dompet sumber wajib dipilih.' })
      .int()
      .positive('Dompet sumber wajib dipilih.'),
    amount: moneyDecimalSchema,
    notes: z.string().trim().max(2000).optional().nullable(),
    idempotencyKey: z.string().trim().max(128).optional().nullable(),
  })
  .refine((data) => Boolean(data.categoryId || data.categoryName), {
    message: 'Kategori pengeluaran wajib dipilih.',
    path: ['categoryId'],
  });

export const updateExpenseSchema = z
  .object({
    transactionDate: isoDateSchema.optional(),
    title: requiredString('Nama pengeluaran')
      .trim()
      .min(2, 'Nama pengeluaran minimal 2 karakter.')
      .max(150)
      .optional(),
    categoryId: z.coerce.number().int().positive().optional(),
    categoryName: z.string().trim().min(1).max(80).optional(),
    walletId: z.coerce
      .number({ error: 'Dompet sumber wajib dipilih.' })
      .int()
      .positive('Dompet sumber wajib dipilih.')
      .optional(),
    amount: moneyDecimalSchema.optional(),
    notes: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Minimal satu field harus diperbarui.',
  });

export const createRecurringExpenseSchema = z
  .object({
    title: requiredString('Nama tagihan')
      .trim()
      .min(2, 'Nama tagihan minimal 2 karakter.')
      .max(150),
    categoryId: z.coerce.number().int().positive().optional(),
    categoryName: z.string().trim().min(1).max(80).optional(),
    defaultWalletId: z.coerce
      .number({ error: 'Dompet rencana pembayaran wajib dipilih.' })
      .int()
      .positive('Dompet rencana pembayaran wajib dipilih.'),
    amount: moneyDecimalSchema,
    startDate: isoDateSchema,
    nextDueDate: isoDateSchema,
    period: z.nativeEnum(RecurringPeriod).default(RecurringPeriod.MONTHLY),
    notes: z.string().trim().max(2000).optional().nullable(),
    idempotencyKey: z.string().trim().max(128).optional().nullable(),
  })
  .refine((data) => Boolean(data.categoryId || data.categoryName), {
    message: 'Kategori tagihan rutin wajib dipilih.',
    path: ['categoryId'],
  });

export const updateRecurringExpenseSchema = z
  .object({
    title: requiredString('Nama tagihan')
      .trim()
      .min(2, 'Nama tagihan minimal 2 karakter.')
      .max(150)
      .optional(),
    categoryId: z.coerce.number().int().positive().optional(),
    categoryName: z.string().trim().min(1).max(80).optional(),
    defaultWalletId: z.coerce
      .number({ error: 'Dompet rencana pembayaran wajib dipilih.' })
      .int()
      .positive('Dompet rencana pembayaran wajib dipilih.')
      .optional(),
    amount: moneyDecimalSchema.optional(),
    startDate: isoDateSchema.optional(),
    nextDueDate: isoDateSchema.optional(),
    period: z.nativeEnum(RecurringPeriod).optional(),
    notes: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Minimal satu field harus diperbarui.',
  });

export const payRecurringExpenseSchema = z.object({
  walletId: z.coerce.number().int().positive('Dompet pembayaran wajib dipilih.'),
  paidAt: isoDateSchema.optional(),
  amount: moneyDecimalSchema.optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
  idempotencyKey: z.string().trim().max(128).optional().nullable(),
});

export const deleteExpenseBodySchema = z.object({
  reason: z.string().trim().max(500).optional().nullable(),
});
