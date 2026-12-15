import type { AuthUser } from '../../models/user.model';
import type { DashboardSummary } from '../../models/dashboard.model';
import type { InvoicePage } from '../../models/invoice.model';
import { formatDate } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { escapeHtml, icon, layout, statusBadge } from '../layout';

export interface DashboardPageOptions {
  user: AuthUser;
  summary: DashboardSummary;
  page: InvoicePage;
  filters: { status: string; q: string };
  notice?: string | null;
  error?: string | null;
}

const STATUS_OPTIONS = ['ALL', 'DRAFT', 'SENT', 'OVERDUE', 'PAID'] as const;

export function dashboardPage({ user, summary, page, filters, notice, error }: DashboardPageOptions): string {
  const money = (cents: number) => formatMoney(cents, user.currency);
  const unpaidCount = summary.counts.SENT + summary.counts.OVERDUE;
  const from = page.total === 0 ? 0 : (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);
  const query = (targetPage: number) => {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);
    if (filters.q) params.set('q', filters.q);
    if (targetPage > 1) params.set('page', String(targetPage));
    const qs = params.toString();
    return `/dashboard${qs ? `?${qs}` : ''}`;
  };

  const rows = page.invoices
    .map(
      (invoice) => `
      <tr>
        <td>
          <a class="strong" href="/invoices/${escapeHtml(invoice.id)}">${escapeHtml(invoice.number)}</a>
          <div class="muted">${invoice.items.length} line item${invoice.items.length === 1 ? '' : 's'}</div>
        </td>
        <td>
          ${escapeHtml(invoice.client.name)}
          ${invoice.client.company ? `<div class="muted">${escapeHtml(invoice.client.company)}</div>` : ''}
        </td>
        <td class="muted">${formatDate(invoice.issueDate)}</td>
        <td class="muted">${formatDate(invoice.dueDate)}</td>
        <td>${statusBadge(invoice.status)}</td>
        <td class="num strong">${money(invoice.totalCents)}</td>
        <td class="num"><a class="btn btn-secondary btn-sm" href="/invoices/${escapeHtml(invoice.id)}">View</a></td>
      </tr>`,
    )
    .join('');

  const content = `
<div class="page-head">
  <div>
    <h1>Dashboard</h1>
    <p class="sub">${summary.clientCount} client${summary.clientCount === 1 ? '' : 's'} · ${page.total} invoice${page.total === 1 ? '' : 's'}${filters.status !== 'ALL' || filters.q ? ' matching this filter' : ''}</p>
  </div>
  <div class="head-actions">
    <a class="btn" href="/invoices/new">${icon('plus')} New invoice</a>
  </div>
</div>

<div class="stats">
  <div class="stat">
    <div class="label">Outstanding</div>
    <div class="value">${money(summary.outstandingCents)}</div>
    <div class="hint"><strong>${unpaidCount}</strong> invoice${unpaidCount === 1 ? '' : 's'} waiting to be paid</div>
  </div>
  <div class="stat">
    <div class="label">Paid</div>
    <div class="value">${money(summary.paidCents)}</div>
    <div class="hint"><strong>${summary.counts.PAID}</strong> invoice${summary.counts.PAID === 1 ? '' : 's'} settled</div>
  </div>
  <div class="stat${summary.overdueCount > 0 ? ' is-alert' : ''}">
    <div class="label">Overdue</div>
    <div class="value">${summary.overdueCount}</div>
    <div class="hint">${summary.overdueCount > 0 ? `${money(summary.overdueCents)} past the due date` : 'Nothing past due'}</div>
  </div>
  <div class="stat">
    <div class="label">Drafts</div>
    <div class="value">${summary.counts.DRAFT}</div>
    <div class="hint">${summary.draftCents > 0 ? `${money(summary.draftCents)} not sent yet` : 'Nothing in progress'}</div>
  </div>
</div>

<div class="card">
  <div class="filters">
    <form method="get" action="/dashboard">
      <div class="search">
        ${icon('search')}
        <input type="text" name="q" value="${escapeHtml(filters.q)}" placeholder="Search invoice number or client" aria-label="Search invoices" />
      </div>
      <select name="status" aria-label="Filter by status">
        ${STATUS_OPTIONS.map(
          (option) =>
            `<option value="${option}"${filters.status === option ? ' selected' : ''}>${option === 'ALL' ? 'All statuses' : option.charAt(0) + option.slice(1).toLowerCase()}</option>`,
        ).join('')}
      </select>
      <button class="btn btn-secondary btn-sm" type="submit">Apply</button>
      ${filters.status !== 'ALL' || filters.q ? '<a class="small" href="/dashboard">Reset</a>' : ''}
    </form>
  </div>

  ${
    page.invoices.length === 0
      ? `<div class="table-empty">
          <h3>${filters.q || filters.status !== 'ALL' ? 'No invoices match this filter' : 'No invoices yet'}</h3>
          <p>${filters.q || filters.status !== 'ALL' ? 'Try a different status or search term.' : 'Create your first invoice and it will show up here.'}</p>
          <a class="btn" href="/invoices/new">${icon('plus')} New invoice</a>
        </div>`
      : `<div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Client</th>
              <th>Issued</th>
              <th>Due</th>
              <th>Status</th>
              <th class="num">Total</th>
              <th></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="pagination">
        <span>Showing ${from} to ${to} of ${page.total}</span>
        <span class="row">
          ${page.page > 1 ? `<a class="btn btn-secondary btn-sm" href="${query(page.page - 1)}">Previous</a>` : '<span class="btn btn-secondary btn-sm" style="opacity:.5;pointer-events:none">Previous</span>'}
          ${page.page < page.totalPages ? `<a class="btn btn-secondary btn-sm" href="${query(page.page + 1)}">Next</a>` : '<span class="btn btn-secondary btn-sm" style="opacity:.5;pointer-events:none">Next</span>'}
        </span>
      </div>`
  }
</div>`;

  return layout({ title: 'Dashboard', user, active: 'dashboard', content, notice, error });
}
