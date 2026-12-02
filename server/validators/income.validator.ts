import { z } from 'zod';
import { isoDateSchema, moneyDecimalSchema, requiredString } from './common.validator';

export const listIncomesQuerySchema = z.object({
  search: z.string().trim().max(150).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  walletId: z.coerce.number().int().positive().optional(),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  includeCancelled: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const createIncomeSchema = z
  .object({
    transactionDate: isoDateSchema,
    title: requiredString('Nama pemasukan')
      .trim()
      .min(2, 'Nama pemasukan minimal 2 karakter.')
      .max(150),
    categoryId: z.coerce.number().int().positive().optional(),
    categoryName: z.string().trim().min(1).max(80).optional(),
    walletId: z.coerce
      .number({ error: 'Dompet tujuan wajib dipilih.' })
      .int()
      .positive('Dompet tujuan wajib dipilih.'),
    amount: moneyDecimalSchema,
    source: requiredString('Sumber pemasukan')
      .trim()
      .min(2, 'Sumber pemasukan minimal 2 karakter.')
      .max(120),
    notes: z.string().trim().max(2000).optional().nullable(),
    idempotencyKey: z.string().trim().max(128).optional().nullable(),
  })
  .refine((data) => Boolean(data.categoryId || data.categoryName), {
    message: 'Kategori pemasukan wajib dipilih.',
    path: ['categoryId'],
  });

export const updateIncomeSchema = z
  .object({
    transactionDate: isoDateSchema.optional(),
    title: requiredString('Nama pemasukan')
      .trim()
      .min(2, 'Nama pemasukan minimal 2 karakter.')
      .max(150)
      .optional(),
    categoryId: z.coerce.number().int().positive().optional(),
    categoryName: z.string().trim().min(1).max(80).optional(),
    walletId: z.coerce
      .number({ error: 'Dompet tujuan wajib dipilih.' })
      .int()
      .positive('Dompet tujuan wajib dipilih.')
      .optional(),
    amount: moneyDecimalSchema.optional(),
    source: requiredString('Sumber pemasukan')
      .trim()
      .min(2, 'Sumber pemasukan minimal 2 karakter.')
      .max(120)
      .optional(),
    notes: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Minimal satu field harus diperbarui.',
  });

export const deleteIncomeBodySchema = z.object({
  reason: z.string().trim().max(500).optional().nullable(),
});
