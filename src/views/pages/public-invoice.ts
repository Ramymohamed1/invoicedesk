import { formatMoney } from '../../lib/money';
import { formatInvoiceDate, invoiceLabels, type InvoiceLang } from '../../lib/i18n';
import type { PublicInvoice } from '../../models/invoice.model';
import { escapeHtml } from '../layout';

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%234f46e5'/%3E%3Ctext x='32' y='43' font-family='Helvetica,Arial' font-size='26' font-weight='bold' fill='white' text-anchor='middle'%3EID%3C/text%3E%3C/svg%3E";

export interface PublicInvoicePageOptions {
  invoice: PublicInvoice;
  lang: InvoiceLang;
  notice?: string | null;
  error?: string | null;
}

export function publicInvoicePage({ invoice, lang, notice, error }: PublicInvoicePageOptions): string {
  const L = invoiceLabels(lang);
  const rtl = L.rtl;
  const otherLang: InvoiceLang = lang === 'ar' ? 'en' : 'ar';
  const money = (cents: number) => formatMoney(cents, invoice.currency);
  const date = (value: Date) => formatInvoiceDate(value, lang);
  const business = invoice.user;
  const isPaid = invoice.status === 'PAID';
  const claimPending = !isPaid && Boolean(invoice.paymentClaimedAt);
  const base = `/i/${escapeHtml(invoice.publicId)}`;

  const businessLines = [
    business.businessEmail,
    business.businessPhone,
    business.businessAddress,
    business.taxRegistrationNumber ? `${L.taxRegistration}: ${business.taxRegistrationNumber}` : null,
  ].filter(Boolean) as string[];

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

  const statusKey = invoice.status.toLowerCase();
  const statusLabel = L.status[invoice.status] ?? invoice.status;

  return `<!doctype html>
<html lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(L.documentTitle)} ${escapeHtml(invoice.number)} · ${escapeHtml(business.businessName)}</title>
<link rel="stylesheet" href="/styles.css" />
<link rel="icon" href="${FAVICON}" />
</head>
<body class="public-body">
<div class="public-wrap">
  <div class="public-bar">
    <div class="who">${escapeHtml(L.documentTitle)} ${escapeHtml(invoice.number)} ${escapeHtml(L.invoiceFrom)} <strong>${escapeHtml(business.businessName)}</strong></div>
    <div class="row" style="gap:14px">
      <span class="small muted">${escapeHtml(L.dueShort)} ${date(invoice.dueDate)}</span>
      <a class="lang-switch" href="${base}?lang=${otherLang}" hreflang="${otherLang}" lang="${otherLang}">${escapeHtml(L.otherLanguageName)}</a>
    </div>
  </div>

  ${error ? `<div class="banner banner-error">${escapeHtml(error)}</div>` : ''}
  ${notice ? `<div class="banner banner-notice">${escapeHtml(notice)}</div>` : ''}

  <div class="invoice-doc${rtl ? ' rtl' : ''}">
    <div class="doc-head">
      <div class="doc-biz">
        ${business.logoMimeType ? `<img class="doc-logo" src="${base}/logo" alt="${escapeHtml(business.businessName)}" />` : ''}
        <h2>${escapeHtml(business.businessName)}</h2>
        ${businessLines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}
      </div>
      <div class="doc-title">
        <h1>${escapeHtml(L.documentTitle)}</h1>
        <div class="number">${escapeHtml(invoice.number)}</div>
        <span class="badge badge-${escapeHtml(statusKey)}">${escapeHtml(statusLabel)}</span>
      </div>
    </div>

    <div class="doc-parties">
      <div>
        <div class="doc-label">${escapeHtml(L.billedTo)}</div>
        <div class="name">${escapeHtml(invoice.client.name)}</div>
        ${invoice.client.company ? `<div class="line">${escapeHtml(invoice.client.company)}</div>` : ''}
        ${invoice.client.email ? `<div class="line">${escapeHtml(invoice.client.email)}</div>` : ''}
        ${invoice.client.address ? `<div class="line">${escapeHtml(invoice.client.address)}</div>` : ''}
      </div>
      <div class="doc-meta">
        <div><dt>${escapeHtml(L.issueDate)}</dt><dd>${date(invoice.issueDate)}</dd></div>
        <div><dt>${escapeHtml(L.dueDate)}</dt><dd>${date(invoice.dueDate)}</dd></div>
        <div><dt>${escapeHtml(L.amountDue)}</dt><dd>${money(invoice.totalCents)}</dd></div>
      </div>
    </div>

    <table class="doc-table">
      <thead>
        <tr><th>${escapeHtml(L.description)}</th><th class="num">${escapeHtml(L.qty)}</th><th class="num">${escapeHtml(L.unitPrice)}</th><th class="num">${escapeHtml(L.amount)}</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="doc-totals">
      <div class="row"><span>${escapeHtml(L.subtotal)}</span><span>${money(invoice.subtotalCents)}</span></div>
      <div class="row"><span>${escapeHtml(L.tax)} (${Number(invoice.taxRate).toFixed(2).replace(/\.00$/, '')}%)</span><span>${money(invoice.taxCents)}</span></div>
      <div class="grand"><span>${escapeHtml(L.total)}</span><span>${money(invoice.totalCents)}</span></div>
    </div>

    ${invoice.notes ? `<div class="doc-notes"><div class="doc-label">${escapeHtml(L.notes)}</div>${escapeHtml(invoice.notes)}</div>` : ''}

    ${
      isPaid
        ? `<div class="paid-banner"><strong>${escapeHtml(L.paidTitle)}</strong>${invoice.paidAt ? ` ${escapeHtml(L.paidOn)} ${date(invoice.paidAt)}` : ''} · ${escapeHtml(L.paidThanks)}</div>`
        : ''
    }
    ${
      claimPending
        ? `<div class="claim-banner">${escapeHtml(L.claimPending)}${
            invoice.paymentClaimedAt ? ` <span class="muted small">(${date(invoice.paymentClaimedAt)})</span>` : ''
          }</div>`
        : ''
    }

    <div class="doc-actions">
      <a class="btn btn-secondary" href="${base}/pdf?lang=${lang}">${escapeHtml(L.downloadPdf)}</a>
      ${
        isPaid || claimPending
          ? ''
          : `<form method="post" action="${base}/claim" class="claim-form"><button class="btn" type="submit">${escapeHtml(L.claimButton)}</button></form>`
      }
    </div>
    ${isPaid || claimPending ? '' : `<p class="claim-help">${escapeHtml(L.claimHelp)}</p>`}
  </div>

  <p class="public-foot">${escapeHtml(L.documentTitle)} ${escapeHtml(invoice.number)} · ${escapeHtml(business.businessName)}${business.businessEmail ? ` · ${escapeHtml(business.businessEmail)}` : ''}</p>
</div>
</body>
</html>`;
}
