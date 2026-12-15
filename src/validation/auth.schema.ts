import { z } from 'zod';
import { CURRENCIES } from '../lib/money';

const email = z.string().trim().toLowerCase().max(180).pipe(z.email('Enter a valid email address'));

export const registerSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name must be at least 2 characters').max(120),
  email,
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be 72 characters or fewer'),
  currency: z.enum(CURRENCIES).default('USD'),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(72),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
