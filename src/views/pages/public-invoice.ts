import { formatDate } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import type { PublicInvoice } from '../../models/invoice.model';
import { escapeHtml, statusBadge } from '../layout';

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%234f46e5'/%3E%3Ctext x='32' y='43' font-family='Helvetica,Arial' font-size='26' font-weight='bold' fill='white' text-anchor='middle'%3EID%3C/text%3E%3C/svg%3E";

export interface PublicInvoicePageOptions {
  invoice: PublicInvoice;
  notice?: string | null;
  error?: string | null;
}

export function publicInvoicePage({ invoice, notice, error }: PublicInvoicePageOptions): string {
  const money = (cents: number) => formatMoney(cents, invoice.currency);
  const business = invoice.user;
  const isPaid = invoice.status === 'PAID';
  const businessLines = [business.businessEmail, business.businessPhone, business.businessAddress].filter(Boolean) as string[];

  const rows = invoice.items
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.description)}</td>
        <td class="num">${Number(item.quantity)}</td>
        <td class="num">${money(item.unitPriceCents)}</td>
        <td class="num">${money(item.amountCents)}</td>
      </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Invoice ${escapeHtml(invoice.number)} · ${escapeHtml(business.businessName)}</title>
<link rel="stylesheet" href="/styles.css" />
<link rel="icon" href="${FAVICON}" />
</head>
<body class="public-body">
<div class="public-wrap">
  <div class="public-bar">
    <div class="who">Invoice ${escapeHtml(invoice.number)} from <strong>${escapeHtml(business.businessName)}</strong></div>
    <span class="small muted">Due ${formatDate(invoice.dueDate)}</span>
  </div>

  ${error ? `<div class="banner banner-error">${escapeHtml(error)}</div>` : ''}
  ${notice ? `<div class="banner banner-notice">${escapeHtml(notice)}</div>` : ''}

  <div class="invoice-doc">
    <div class="doc-head">
      <div class="doc-biz">
        <h2>${escapeHtml(business.businessName)}</h2>
        ${businessLines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
      </div>
      <div class="doc-title">
        <h1>INVOICE</h1>
        <div class="number">${escapeHtml(invoice.number)}</div>
        ${statusBadge(invoice.status)}
      </div>
    </div>

    <div class="doc-parties">
      <div>
        <div class="doc-label">Billed to</div>
        <div class="name">${escapeHtml(invoice.client.name)}</div>
        ${invoice.client.company ? `<div class="line">${escapeHtml(invoice.client.company)}</div>` : ''}
        ${invoice.client.email ? `<div class="line">${escapeHtml(invoice.client.email)}</div>` : ''}
        ${invoice.client.address ? `<div class="line">${escapeHtml(invoice.client.address)}</div>` : ''}
      </div>
      <div class="doc-meta">
        <div><dt>Issue date</dt><dd>${formatDate(invoice.issueDate)}</dd></div>
        <div><dt>Due date</dt><dd>${formatDate(invoice.dueDate)}</dd></div>
        <div><dt>Amount due</dt><dd>${money(invoice.totalCents)}</dd></div>
      </div>
    </div>

    <table class="doc-table">
      <thead>
        <tr><th>Description</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Amount</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="doc-totals">
      <div class="row"><span>Subtotal</span><span>${money(invoice.subtotalCents)}</span></div>
      <div class="row"><span>Tax (${Number(invoice.taxRate).toFixed(2).replace(/\.00$/, '')}%)</span><span>${money(invoice.taxCents)}</span></div>
      <div class="grand"><span>Total</span><span>${money(invoice.totalCents)}</span></div>
    </div>

    ${invoice.notes ? `<div class="doc-notes"><div class="doc-label">Notes</div>${escapeHtml(invoice.notes)}</div>` : ''}

    ${
      isPaid
        ? `<div class="paid-banner"><strong>Paid</strong>${invoice.paidAt ? ` on ${formatDate(invoice.paidAt)}` : ''} · thank you.</div>`
        : ''
    }

    <div class="doc-actions">
      <a class="btn btn-secondary" href="/i/${escapeHtml(invoice.publicId)}/pdf">Download PDF</a>
      ${
        isPaid
          ? ''
          : `<form method="post" action="/i/${escapeHtml(invoice.publicId)}/pay"><button class="btn" type="submit">Mark as paid</button></form>`
      }
    </div>
  </div>

  <p class="public-foot">Invoice ${escapeHtml(invoice.number)} · ${escapeHtml(business.businessName)}${business.businessEmail ? ` · ${escapeHtml(business.businessEmail)}` : ''}</p>
</div>
</body>
</html>`;
}
