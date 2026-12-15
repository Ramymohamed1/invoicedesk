import { authLayout, escapeHtml } from '../layout';
import { CURRENCIES } from '../../lib/money';

export interface LoginPageOptions {
  error?: string | null;
  notice?: string | null;
  email?: string;
  next?: string;
}

export function loginPage({ error, notice, email = '', next = '' }: LoginPageOptions): string {
  const body = `
<h1>Welcome back</h1>
<p class="sub">Sign in to manage your invoices.</p>
${error ? `<div class="banner banner-error">${escapeHtml(error)}</div>` : ''}
${notice ? `<div class="banner banner-notice">${escapeHtml(notice)}</div>` : ''}
<form method="post" action="/login" novalidate>
  <input type="hidden" name="next" value="${escapeHtml(next)}" />
  <div class="field">
    <label for="email">Email</label>
    <input id="email" name="email" type="email" autocomplete="email" required value="${escapeHtml(email)}" placeholder="you@studio.com" />
  </div>
  <div class="field">
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required placeholder="••••••••" />
  </div>
  <button class="btn btn-block" type="submit">Sign in</button>
</form>
<p class="auth-foot">New here? <a href="/register">Create an account</a></p>
<div class="demo-hint">
  <strong>Demo account</strong><br />
  <code>demo@invoicedesk.dev</code> / <code>demo1234</code>
</div>`;

  return authLayout('Sign in', body);
}

export interface RegisterPageOptions {
  error?: string | null;
  errors?: { field: string; message: string }[];
  values?: { businessName?: string; email?: string; currency?: string };
}

export function registerPage({ error, errors = [], values = {} }: RegisterPageOptions): string {
  const fieldError = (field: string) => {
    const match = errors.find((item) => item.field === field);
    return match ? `<span class="field-error">${escapeHtml(match.message)}</span>` : '';
  };
  const invalid = (field: string) => (errors.some((item) => item.field === field) ? ' invalid' : '');
  const currency = values.currency ?? 'USD';

  const body = `
<h1>Create your account</h1>
<p class="sub">Set up your business and start invoicing in a minute.</p>
${error ? `<div class="banner banner-error">${escapeHtml(error)}</div>` : ''}
<form method="post" action="/register" novalidate>
  <div class="field">
    <label for="businessName">Business name</label>
    <input id="businessName" name="businessName" type="text" required value="${escapeHtml(values.businessName ?? '')}" placeholder="Ramy Mohamed Studio" class="${invalid('businessName').trim()}" />
    ${fieldError('businessName')}
  </div>
  <div class="field">
    <label for="email">Email</label>
    <input id="email" name="email" type="email" autocomplete="email" required value="${escapeHtml(values.email ?? '')}" placeholder="you@studio.com" class="${invalid('email').trim()}" />
    ${fieldError('email')}
  </div>
  <div class="field">
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="new-password" required placeholder="At least 8 characters" class="${invalid('password').trim()}" />
    ${fieldError('password')}
  </div>
  <div class="field">
    <label for="currency">Currency</label>
    <select id="currency" name="currency">
      ${CURRENCIES.map((code) => `<option value="${code}"${code === currency ? ' selected' : ''}>${code}</option>`).join('')}
    </select>
  </div>
  <button class="btn btn-block" type="submit">Create account</button>
</form>
<p class="auth-foot">Already have an account? <a href="/login">Sign in</a></p>`;

  return authLayout('Create account', body);
}
