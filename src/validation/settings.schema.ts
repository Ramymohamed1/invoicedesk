import { z } from 'zod';
import { INVOICE_LANGUAGES } from '../lib/i18n';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined));

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(180)
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined))
  .refine((value) => value === undefined || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value), {
    message: 'Enter a valid email address',
  });

const PREFIX_MESSAGE = 'Use 2 to 10 letters or digits, for example INV';

export const profileSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name must be at least 2 characters').max(120),
  businessEmail: optionalEmail,
  businessPhone: optionalText(40),
  businessAddress: optionalText(400),
  invoicePrefix: z
    .string()
    .trim()
    .min(2, PREFIX_MESSAGE)
    .max(10, PREFIX_MESSAGE)
    .transform((value) => value.toUpperCase())
    .refine((value) => /^[A-Z0-9]+$/.test(value), { message: PREFIX_MESSAGE }),
  taxRegistrationNumber: optionalText(60),
  invoiceLanguage: z.enum(INVOICE_LANGUAGES),
});

export type ProfileValues = z.infer<typeof profileSchema>;

export const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(72),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(72, 'Password must be 72 characters or fewer'),
    confirmPassword: z.string().min(1, 'Repeat the new password').max(72),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'The two new passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    message: 'Choose a password you have not used here before',
    path: ['newPassword'],
  });

export type PasswordValues = z.infer<typeof passwordSchema>;
