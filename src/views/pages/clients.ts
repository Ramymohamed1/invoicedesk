import type { AuthUser } from '../../models/user.model';
import { escapeHtml, icon, layout } from '../layout';

export interface ClientRow {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  _count: { invoices: number };
}

export interface ClientsPageOptions {
  user: AuthUser;
  clients: ClientRow[];
  search: string;
  notice?: string | null;
  error?: string | null;
}

export function clientsPage({ user, clients, search, notice, error }: ClientsPageOptions): string {
  const rows = clients
    .map(
      (client) => `
      <tr>
        <td>
          <span class="strong">${escapeHtml(client.name)}</span>
          ${client.company ? `<div class="muted">${escapeHtml(client.company)}</div>` : ''}
        </td>
        <td class="muted">${client.email ? escapeHtml(client.email) : '<span class="muted">Not set</span>'}</td>
        <td>${client._count.invoices}</td>
        <td class="num">
          <span class="row" style="justify-content:flex-end">
            <a class="btn btn-secondary btn-sm" href="/clients/${escapeHtml(client.id)}/edit">Edit</a>
            <form method="post" action="/clients/${escapeHtml(client.id)}/delete" data-confirm="Delete ${escapeHtml(client.name)}? This cannot be undone.">
              <button class="btn btn-danger btn-sm" type="submit">Delete</button>
            </form>
          </span>
        </td>
      </tr>`,
    )
    .join('');

  const content = `
<div class="page-head">
  <div>
    <h1>Clients</h1>
    <p class="sub">Everyone you invoice, in one place.</p>
  </div>
  <div class="head-actions">
    <a class="btn" href="/clients/new">${icon('plus')} New client</a>
  </div>
</div>

<div class="card">
  <div class="filters">
    <form method="get" action="/clients">
      <div class="search">
        ${icon('search')}
        <input type="text" name="q" value="${escapeHtml(search)}" placeholder="Search by name, company or email" aria-label="Search clients" />
      </div>
      <button class="btn btn-secondary btn-sm" type="submit">Search</button>
      ${search ? '<a class="small" href="/clients">Reset</a>' : ''}
    </form>
  </div>
  ${
    clients.length === 0
      ? `<div class="table-empty">
          <h3>${search ? 'No clients match that search' : 'No clients yet'}</h3>
          <p>${search ? 'Try a different name or email.' : 'Add a client before you create an invoice for them.'}</p>
          <a class="btn" href="/clients/new">${icon('plus')} New client</a>
        </div>`
      : `<div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Client</th><th>Email</th><th>Invoices</th><th class="num">Actions</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`
  }
</div>`;

  return layout({ title: 'Clients', user, active: 'clients', content, notice, error });
}

export interface ClientFormValues {
  name: string;
  company: string;
  email: string;
  address: string;
  notes: string;
}

export interface ClientFormPageOptions {
  user: AuthUser;
  mode: 'create' | 'edit';
  values: ClientFormValues;
  errors?: { field: string; message: string }[];
  clientId?: string;
  error?: string | null;
}

export function clientFormPage({ user, mode, values, errors = [], clientId, error }: ClientFormPageOptions): string {
  const fieldError = (field: string) => {
    const match = errors.find((item) => item.field === field);
    return match ? `<span class="field-error">${escapeHtml(match.message)}</span>` : '';
  };
  const invalid = (field: string) => (errors.some((item) => item.field === field) ? ' invalid' : '');
  const action = mode === 'create' ? '/clients' : `/clients/${escapeHtml(clientId ?? '')}`;

  const content = `
<div class="page-head">
  <div>
    <h1>${mode === 'create' ? 'New client' : 'Edit client'}</h1>
    <p class="sub">Clients appear on your invoices and in the dashboard.</p>
  </div>
  <div class="head-actions">
    <a class="btn btn-secondary" href="/clients">${icon('arrow')} Back to clients</a>
  </div>
</div>

<div class="card">
  <div class="card-body">
    <form method="post" action="${action}" novalidate>
      <div class="form-grid">
        <div class="field">
          <label for="name">Name</label>
          <input id="name" name="name" type="text" required value="${escapeHtml(values.name)}" placeholder="Sara Mansour" class="${invalid('name').trim()}" />
          ${fieldError('name')}
        </div>
        <div class="field">
          <label for="company">Company</label>
          <input id="company" name="company" type="text" value="${escapeHtml(values.company)}" placeholder="Northwind Trading" class="${invalid('company').trim()}" />
          ${fieldError('company')}
        </div>
        <div class="field">
          <label for="email">Email</label>
          <input id="email" name="email" type="email" value="${escapeHtml(values.email)}" placeholder="sara@northwind.co" class="${invalid('email').trim()}" />
          ${fieldError('email')}
        </div>
        <div class="field">
          <label for="address">Address</label>
          <input id="address" name="address" type="text" value="${escapeHtml(values.address)}" placeholder="14 El Geish Street, Mansoura" class="${invalid('address').trim()}" />
          ${fieldError('address')}
        </div>
      </div>
      <div class="field">
        <label for="notes">Notes</label>
        <textarea id="notes" name="notes" placeholder="Anything you want to remember about this client (only you can see it)." class="${invalid('notes').trim()}">${escapeHtml(values.notes)}</textarea>
        ${fieldError('notes')}
      </div>
      <div class="form-actions">
        <button class="btn" type="submit">${mode === 'create' ? 'Create client' : 'Save changes'}</button>
        <a class="btn btn-secondary" href="/clients">Cancel</a>
      </div>
    </form>
  </div>
</div>`;

  return layout({ title: mode === 'create' ? 'New client' : 'Edit client', user, active: 'clients', content, error });
}
