import { z } from 'zod';
import { DATE_ONLY_PATTERN } from '../lib/dates';

const dateOnly = z.string().regex(DATE_ONLY_PATTERN, 'Use the YYYY-MM-DD format');

export const lineItemSchema = z.object({
  description: z.string().trim().min(1, 'Describe the line item').max(200),
  quantity: z.coerce.number().positive('Quantity must be more than 0').max(100_000),
  unitPrice: z.coerce.number().min(0, 'Unit price cannot be negative').max(10_000_000),
});

export const invoiceInputSchema = z
  .object({
    clientId: z.string().trim().min(1, 'Choose a client'),
    issueDate: dateOnly,
    dueDate: dateOnly,
    taxRate: z.coerce.number().min(0, 'Tax rate cannot be negative').max(100, 'Tax rate cannot be over 100').default(0),
    notes: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .transform((value) => (value && value.length > 0 ? value : undefined)),
    items: z.array(lineItemSchema).min(1, 'Add at least one line item').max(100),
  })
  .refine((value) => value.dueDate >= value.issueDate, {
    message: 'Due date cannot be before the issue date',
    path: ['dueDate'],
  });

export const invoiceStatusSchema = z.object({
  status: z.enum(['DRAFT', 'SENT', 'PAID'], { message: 'Status must be DRAFT, SENT or PAID' }),
});

export type InvoiceInput = z.infer<typeof invoiceInputSchema>;
export type LineItemInput = z.infer<typeof lineItemSchema>;
export type InvoiceStatusInput = z.infer<typeof invoiceStatusSchema>;
