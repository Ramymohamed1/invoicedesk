import type { AuthUser } from '../../models/user.model';
import { formatDate } from '../../lib/dates';
import { formatMoney, fromCents } from '../../lib/money';
import type { InvoiceWithClient } from '../../models/invoice.model';
import { escapeHtml, icon, layout, statusBadge } from '../layout';

export interface InvoiceFormValues {
  clientId: string;
  issueDate: string;
  dueDate: string;
  taxRate: string;
  notes: string;
  items: { description: string; quantity: string; unitPrice: string }[];
}

export interface InvoiceFormPageOptions {
  user: AuthUser;
  clients: { id: string; name: string; company: string | null }[];
  values: InvoiceFormValues;
  errors?: { field: string; message: string }[];
  mode: 'create' | 'edit';
  invoiceId?: string;
  invoiceNumber?: string;
  error?: string | null;
}

function itemRow(
  index: number | string,
  item: { description: string; quantity: string; unitPrice: string },
  currency: string,
  invalidField?: string,
): string {
  const quantity = Number(item.quantity || 0);
  const unitPrice = Number(item.unitPrice || 0);
  const amount = formatMoney(Math.round(quantity * unitPrice * 100), currency);

  return `
  <tr class="item-row">
    <td>
      <input type="text" name="items[${index}][description]" value="${escapeHtml(item.description)}" placeholder="Website maintenance, March" aria-label="Description" />
    </td>
    <td style="width:90px">
      <input type="number" name="items[${index}][quantity]" value="${escapeHtml(item.quantity)}" step="0.01" min="0" aria-label="Quantity" />
    </td>
    <td style="width:130px">
      <input type="number" name="items[${index}][unitPrice]" value="${escapeHtml(item.unitPrice)}" step="0.01" min="0" aria-label="Unit price" />
    </td>
    <td style="width:120px" class="num amount row-total" data-amount>${amount}</td>
    <td style="width:44px"><button type="button" class="icon-btn" data-remove-item aria-label="Remove line item">&times;</button></td>
  </tr>`;
}

export function invoiceFormPage({
  user,
  clients,
  values,
  errors = [],
  mode,
  invoiceId,
  invoiceNumber,
  error,
}: InvoiceFormPageOptions): string {
  const fieldError = (field: string) => {
    const match = errors.find((item) => item.field === field);
    return match ? `<span class="field-error">${escapeHtml(match.message)}</span>` : '';
  };
  const invalid = (field: string) => (errors.some((item) => item.field === field) ? ' invalid' : '');
  const generalErrors = errors.filter((item) => item.field === '_' || item.field === 'items');
  const rows = values.items.map((item, index) => itemRow(index, item, user.currency)).join('');

  // Totals are also rendered server side, so the form is correct before app.js runs.
  const subtotalCents = values.items.reduce((sum, item) => {
    const quantity = Number(item.quantity) || 0;
    const unitPrice = Number(item.unitPrice) || 0;
    return sum + Math.round(quantity * unitPrice * 100);
  }, 0);
  const taxCents = Math.round((subtotalCents * (Number(values.taxRate) || 0)) / 100);
  const action = mode === 'create' ? '/invoices' : `/invoices/${escapeHtml(invoiceId ?? '')}`;

  const content = `
<div class="page-head">
  <div>
    <h1>${mode === 'create' ? 'New invoice' : `Edit ${escapeHtml(invoiceNumber ?? 'invoice')}`}</h1>
    <p class="sub">${mode === 'create' ? 'Saved as a draft first, so you can review it before the client sees it.' : 'Draft invoices can still be changed. Sent invoices are locked.'}</p>
  </div>
  <div class="head-actions">
    <a class="btn btn-secondary" href="${mode === 'create' ? '/dashboard' : `/invoices/${escapeHtml(invoiceId ?? '')}`}">${icon('arrow')} Cancel</a>
  </div>
</div>

${generalErrors.length ? `<div class="banner banner-error"><ul>${generalErrors.map((item) => `<li>${escapeHtml(item.message)}</li>`).join('')}</ul></div>` : ''}

<form method="post" action="${action}" id="invoice-form" data-currency="${escapeHtml(user.currency)}" novalidate>
  <div class="card" style="margin-bottom:18px">
    <div class="card-body">
      <div class="form-grid">
        <div class="field">
          <label for="clientId">Client</label>
          <select id="clientId" name="clientId" required class="${invalid('clientId').trim()}">
            <option value="">Choose a client</option>
            ${clients
              .map(
                (client) =>
                  `<option value="${escapeHtml(client.id)}"${client.id === values.clientId ? ' selected' : ''}>${escapeHtml(client.name)}${client.company ? ` (${escapeHtml(client.company)})` : ''}</option>`,
              )
              .join('')}
          </select>
          ${fieldError('clientId')}
          ${clients.length === 0 ? '<span class="hint">No clients yet. <a href="/clients/new">Add one first</a>.</span>' : ''}
        </div>
        <div class="field">
          <label for="taxRate">Tax rate (%)</label>
          <input id="taxRate" name="taxRate" type="number" step="0.01" min="0" max="100" value="${escapeHtml(values.taxRate)}" class="${invalid('taxRate').trim()}" />
          ${fieldError('taxRate')}
        </div>
        <div class="field">
          <label for="issueDate">Issue date</label>
          <input id="issueDate" name="issueDate" type="date" value="${escapeHtml(values.issueDate)}" class="${invalid('issueDate').trim()}" />
          ${fieldError('issueDate')}
        </div>
        <div class="field">
          <label for="dueDate">Due date</label>
          <input id="dueDate" name="dueDate" type="date" value="${escapeHtml(values.dueDate)}" class="${invalid('dueDate').trim()}" />
          ${fieldError('dueDate')}
        </div>
      </div>
    </div>
  </div>

  <div class="card">
    <div class="card-head"><h2>Line items</h2><span class="small muted">Amounts update as you type</span></div>
    <div class="card-body">
      <table class="items-table">
        <thead>
          <tr>
            <th>Description</th>
            <th class="num">Qty</th>
            <th class="num">Unit price</th>
            <th class="num">Amount</th>
            <th></th>
          </tr>
        </thead>
        <tbody id="items-body">${rows}</tbody>
      </table>
      <button type="button" class="btn btn-secondary btn-sm" id="add-item" style="margin-top:12px">${icon('plus')} Add line item</button>

      <div class="totals">
        <div class="totals-row"><span>Subtotal</span><span data-subtotal>${formatMoney(subtotalCents, user.currency)}</span></div>
        <div class="totals-row"><span>Tax</span><span data-tax>${formatMoney(taxCents, user.currency)}</span></div>
        <div class="totals-row grand"><span>Total</span><span data-total>${formatMoney(subtotalCents + taxCents, user.currency)}</span></div>
      </div>
    </div>
  </div>

  <div class="card" style="margin-top:18px">
    <div class="card-body">
      <div class="field" style="margin-bottom:0">
        <label for="notes">Notes for the client</label>
        <textarea id="notes" name="notes" placeholder="Payment by bank transfer within 14 days." class="${invalid('notes').trim()}">${escapeHtml(values.notes)}</textarea>
        ${fieldError('notes')}
      </div>
    </div>
  </div>

  <div class="form-actions" style="margin-top:20px">
    <button class="btn" type="submit">${mode === 'create' ? 'Create draft invoice' : 'Save draft'}</button>
    <a class="btn btn-secondary" href="${mode === 'create' ? '/dashboard' : `/invoices/${escapeHtml(invoiceId ?? '')}`}">Cancel</a>
  </div>
</form>

<template id="item-row-template">${itemRow('__INDEX__', { description: '', quantity: '1', unitPrice: '0' }, user.currency)}</template>`;

  return layout({
    title: mode === 'create' ? 'New invoice' : 'Edit invoice',
    user,
    active: 'new',
    content,
    error,
  });
}

export interface InvoiceDetailPageOptions {
  user: AuthUser;
  invoice: InvoiceWithClient;
  publicUrl: string;
  notice?: string | null;
  error?: string | null;
}

export function invoiceDetailPage({ user, invoice, publicUrl, notice, error }: InvoiceDetailPageOptions): string {
  const money = (cents: number) => formatMoney(cents, invoice.currency);
  const isDraft = invoice.status === 'DRAFT';
  const isPaid = invoice.status === 'PAID';
  const claim = !isPaid && Boolean(invoice.paymentClaimedAt);

  const itemRows = invoice.items
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.description)}</td>
        <td class="num muted">${Number(item.quantity)}</td>
        <td class="num muted">${money(item.unitPriceCents)}</td>
        <td class="num strong">${money(item.amountCents)}</td>
      </tr>`,
    )
    .join('');

  const timeline = [
    { label: 'Created', at: invoice.createdAt, done: true },
    { label: 'Sent to client', at: invoice.sentAt, done: Boolean(invoice.sentAt) },
    { label: 'Client reported payment', at: invoice.paymentClaimedAt, done: Boolean(invoice.paymentClaimedAt) },
    { label: 'Paid', at: invoice.paidAt, done: Boolean(invoice.paidAt) },
  ]
    .map(
      (entry) => `
      <li>
        <span class="dot${entry.done ? ' done' : ''}"></span>
        <span><strong>${entry.label}</strong>${entry.at ? formatDate(entry.at) : 'Not yet'}</span>
      </li>`,
    )
    .join('');

  const content = `
<div class="page-head">
  <div>
    <div class="row" style="gap:10px">
      <h1>${escapeHtml(invoice.number)}</h1>
      ${statusBadge(invoice.status)}
      ${claim ? '<span class="badge badge-claim">Payment reported</span>' : ''}
    </div>
    <p class="sub">${escapeHtml(invoice.client.name)}${invoice.client.company ? ` · ${escapeHtml(invoice.client.company)}` : ''} · ${money(invoice.totalCents)}</p>
  </div>
  <div class="head-actions">
    <a class="btn btn-secondary" href="/invoices/${escapeHtml(invoice.id)}/pdf">${icon('download')} PDF EN</a>
    <a class="btn btn-secondary" href="/invoices/${escapeHtml(invoice.id)}/pdf?lang=ar">PDF عربي</a>
    ${isDraft ? `<a class="btn btn-secondary" href="/invoices/${escapeHtml(invoice.id)}/edit">Edit draft</a>` : ''}
    ${isDraft ? `<form method="post" action="/invoices/${escapeHtml(invoice.id)}/status"><input type="hidden" name="status" value="SENT" /><button class="btn btn-secondary" type="submit">Mark as sent</button></form>` : ''}
    ${!isPaid ? `<form method="post" action="/invoices/${escapeHtml(invoice.id)}/status"><input type="hidden" name="status" value="PAID" /><button class="btn" type="submit">${icon('check')} Mark as paid</button></form>` : ''}
  </div>
</div>

${
  claim
    ? `<div class="claim-card">
  <div>
    <strong>${escapeHtml(invoice.client.name)} says they paid</strong>
    <p class="small muted">They pressed "I have paid" on the public page on ${formatDate(invoice.paymentClaimedAt!)}. Check your account, then confirm or dismiss it.</p>
  </div>
  <div class="row">
    <form method="post" action="/invoices/${escapeHtml(invoice.id)}/claim/confirm"><button class="btn" type="submit">${icon('check')} Confirm payment</button></form>
    <form method="post" action="/invoices/${escapeHtml(invoice.id)}/claim/dismiss"><button class="btn btn-secondary" type="submit">Not received</button></form>
  </div>
</div>`
    : ''
}

<div class="detail-grid">
  <div class="card">
    <div class="card-head">
      <h2>Invoice</h2>
      <span class="small muted">Issued ${formatDate(invoice.issueDate)} · Due ${formatDate(invoice.dueDate)}</span>
    </div>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Amount</th></tr></thead>
        <tbody>${itemRows}</tbody>
      </table>
    </div>
    <div class="card-body">
      <div class="totals" style="margin-top:0">
        <div class="totals-row"><span>Subtotal</span><span>${money(invoice.subtotalCents)}</span></div>
        <div class="totals-row"><span>Tax (${Number(invoice.taxRate).toFixed(2).replace(/\.00$/, '')}%)</span><span>${money(invoice.taxCents)}</span></div>
        <div class="totals-row grand"><span>Total</span><span>${money(invoice.totalCents)}</span></div>
      </div>
      ${invoice.notes ? `<div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--line)"><div class="doc-label">Notes</div><p class="small muted" style="white-space:pre-line">${escapeHtml(invoice.notes)}</p></div>` : ''}
    </div>
  </div>

  <div class="stack">
    ${invoice.status === 'DRAFT' ? '' : `<div class="card">
      <div class="card-head"><h2>Share with client</h2></div>
      <div class="card-body">
        <p class="small muted" style="margin-bottom:10px">Anyone with this link can view the invoice and tell you they have paid. Only you can mark it paid. No login needed.</p>
        <div class="share-box">
          <input type="text" id="public-url" value="${escapeHtml(publicUrl)}" readonly aria-label="Public invoice link" />
          <button class="btn btn-secondary btn-sm" type="button" data-copy-target="public-url">Copy</button>
        </div>
        <div style="margin-top:12px"><a class="small" href="${escapeHtml(publicUrl)}" target="_blank" rel="noopener">Open public page</a></div>
      </div>
    </div>`}

    <div class="card">
      <div class="card-head"><h2>Details</h2></div>
      <div class="card-body">
        <dl class="meta-list">
          <div class="meta-row"><dt>Status</dt><dd>${statusBadge(invoice.status)}</dd></div>
          <div class="meta-row"><dt>Issue date</dt><dd>${formatDate(invoice.issueDate)}</dd></div>
          <div class="meta-row"><dt>Due date</dt><dd>${formatDate(invoice.dueDate)}</dd></div>
          <div class="meta-row"><dt>Tax rate</dt><dd>${Number(invoice.taxRate).toFixed(2).replace(/\.00$/, '')}%</dd></div>
          <div class="meta-row"><dt>Client</dt><dd>${escapeHtml(invoice.client.name)}</dd></div>
          ${invoice.client.email ? `<div class="meta-row"><dt>Email</dt><dd>${escapeHtml(invoice.client.email)}</dd></div>` : ''}
        </dl>
        <ul class="timeline" style="margin:18px 0 0;padding:16px 0 0;border-top:1px solid var(--line)">${timeline}</ul>
      </div>
    </div>

    ${isDraft ? `<div class="card"><div class="card-body"><form method="post" action="/invoices/${escapeHtml(invoice.id)}/delete" data-confirm="Delete this draft invoice? This cannot be undone."><button class="btn btn-danger btn-block" type="submit">Delete draft</button></form></div></div>` : ''}
  </div>
</div>`;

  return layout({ title: invoice.number, user, active: 'dashboard', content, notice, error });
}
