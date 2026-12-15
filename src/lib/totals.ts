export interface LineItemInput {
  description: string;
  quantity: number;
  unitPriceCents: number;
}

export interface ComputedLineItem extends LineItemInput {
  amountCents: number;
}

export interface InvoiceTotals {
  lines: ComputedLineItem[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
}

/**
 * Line amounts are rounded to whole cents first, then summed, so the printed
 * subtotal always equals the sum of the printed lines.
 */
export function computeTotals(items: LineItemInput[], taxRate: number): InvoiceTotals {
  const lines = items.map((item) => ({
    ...item,
    amountCents: Math.round(item.quantity * item.unitPriceCents),
  }));

  const subtotalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
  const taxCents = Math.round((subtotalCents * taxRate) / 100);

  return { lines, subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}
