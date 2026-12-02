import { WalletType } from '@prisma/client';
import { z } from 'zod';

const nonNegativeMoneySchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val), {
    message: 'Saldo awal harus berupa angka non-negatif maksimal 2 angka di belakang koma.',
  });

export const createWalletSchema = z.object({
  name: z.string().trim().min(2, 'Nama dompet minimal 2 karakter.').max(100),
  type: z.nativeEnum(WalletType),
  initialBalance: nonNegativeMoneySchema.default('0.00'),
  description: z.string().trim().max(1000).optional(),
  isActive: z.boolean().default(true),
});

export const updateWalletSchema = z.object({
  name: z.string().trim().min(2, 'Nama dompet minimal 2 karakter.').max(100).optional(),
  type: z.nativeEnum(WalletType).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  isActive: z.boolean().optional(),
});
