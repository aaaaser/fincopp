import { z } from 'zod';

export function requiredString(fieldLabel: string) {
  return z.string({
    error: (issue) =>
      issue.input === undefined
        ? `${fieldLabel} wajib diisi.`
        : `${fieldLabel} harus berupa teks.`,
  });
}

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive('ID harus berupa bilangan bulat positif.'),
});

export const moneyDecimalSchema = z
  .union([z.string(), z.number()], {
    error: (issue) =>
      issue.input === undefined
        ? 'Nominal wajib diisi.'
        : 'Nominal harus berupa angka atau teks desimal.',
  })
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val), {
    message: 'Nominal harus berupa angka positif maksimal 2 angka di belakang koma.',
  })
  .refine((val) => Number(val) > 0, {
    message: 'Nominal harus lebih besar dari Rp0.',
  });

export const isoDateSchema = requiredString('Tanggal transaksi')
  .trim()
  .min(1, 'Tanggal transaksi wajib diisi.')
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Format tanggal tidak valid.',
  });
