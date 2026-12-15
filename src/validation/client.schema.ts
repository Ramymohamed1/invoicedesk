import { z } from 'zod';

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

export const clientSchema = z.object({
  name: z.string().trim().min(1, 'Client name is required').max(120),
  company: optionalText(120),
  email: optionalEmail,
  address: optionalText(400),
  notes: optionalText(1000),
});

export type ClientInput = z.infer<typeof clientSchema>;
