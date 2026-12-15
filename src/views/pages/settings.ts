import type { AuthUser } from '../../models/user.model';
import { INVOICE_LANGUAGES, type InvoiceLang } from '../../lib/i18n';
import { LOGO_MAX_BYTES } from '../../lib/logo';
import { escapeHtml, icon, layout } from '../layout';

export interface SettingsPageOptions {
  user: AuthUser;
  values?: {
    businessName: string;
    businessEmail: string;
    businessPhone: string;
    businessAddress: string;
    invoicePrefix: string;
    taxRegistrationNumber: string;
    invoiceLanguage: InvoiceLang;
  };
  errors?: { field: string; message: string }[];
  notice?: string | null;
  error?: string | null;
}

const LANGUAGE_NAMES: Record<InvoiceLang, string> = {
  en: 'English',
  ar: 'العربية (Arabic)',
};

export function settingsPage({ user, values, errors = [], notice, error }: SettingsPageOptions): string {
  const fieldError = (field: string) => {
    const match = errors.find((item) => item.field === field);
    return match ? `<span class="field-error">${escapeHtml(match.message)}</span>` : '';
  };
  const invalid = (field: string) => (errors.some((item) => item.field === field) ? ' invalid' : '');

  const current = values ?? {
    businessName: user.businessName,
    businessEmail: user.businessEmail ?? '',
    businessPhone: user.businessPhone ?? '',
    businessAddress: user.businessAddress ?? '',
    invoicePrefix: user.invoicePrefix,
    taxRegistrationNumber: user.taxRegistrationNumber ?? '',
    invoiceLanguage: (INVOICE_LANGUAGES as readonly string[]).includes(user.invoiceLanguage)
      ? (user.invoiceLanguage as InvoiceLang)
      : 'en',
  };

  const hasLogo = Boolean(user.logoMimeType);

  const content = `
<div class="page-head">
  <div>
    <h1>Settings</h1>
    <p class="sub">These details print on every invoice and PDF your client receives.</p>
  </div>
</div>

<div class="settings-grid">
  <div class="stack">
    <div class="card">
      <div class="card-head">
        <h2>Business details</h2>
        <span class="small muted">Shown on the invoice and the PDF</span>
      </div>
      <div class="card-body">
        <form method="post" action="/settings" novalidate>
          <div class="form-grid">
            <div class="field">
              <label for="businessName">Business name</label>
              <input id="businessName" name="businessName" type="text" required value="${escapeHtml(current.businessName)}" class="${invalid('businessName').trim()}" />
              ${fieldError('businessName')}
            </div>
            <div class="field">
              <label for="businessPhone">Phone</label>
              <input id="businessPhone" name="businessPhone" type="tel" value="${escapeHtml(current.businessPhone)}" placeholder="+20 100 123 4567" class="${invalid('businessPhone').trim()}" />
              ${fieldError('businessPhone')}
            </div>
            <div class="field">
              <label for="businessEmail">Email on the invoice</label>
              <input id="businessEmail" name="businessEmail" type="email" value="${escapeHtml(current.businessEmail)}" placeholder="you@studio.com" class="${invalid('businessEmail').trim()}" />
              ${fieldError('businessEmail')}
            </div>
            <div class="field">
              <label for="taxRegistrationNumber">Tax registration number</label>
              <input id="taxRegistrationNumber" name="taxRegistrationNumber" type="text" value="${escapeHtml(current.taxRegistrationNumber)}" placeholder="Optional, for VAT invoices" class="${invalid('taxRegistrationNumber').trim()}" />
              ${fieldError('taxRegistrationNumber')}
            </div>
            <div class="field">
              <label for="invoicePrefix">Invoice number prefix</label>
              <input id="invoicePrefix" name="invoicePrefix" type="text" value="${escapeHtml(current.invoicePrefix)}" maxlength="10" class="${invalid('invoicePrefix').trim()}" />
              <span class="hint">Next invoice: ${escapeHtml(current.invoicePrefix || 'INV')}-${String(user.nextInvoiceNumber).padStart(4, '0')}. Applies to new invoices only.</span>
              ${fieldError('invoicePrefix')}
            </div>
            <div class="field">
              <label for="invoiceLanguage">Invoice document language</label>
              <select id="invoiceLanguage" name="invoiceLanguage">
                ${INVOICE_LANGUAGES.map(
                  (code) =>
                    `<option value="${code}"${code === current.invoiceLanguage ? ' selected' : ''}>${LANGUAGE_NAMES[code]}</option>`,
                ).join('')}
              </select>
              <span class="hint">The default for the public page and the PDF. A client can switch language on the page.</span>
            </div>
          </div>
          <div class="field" style="margin-bottom:18px">
            <label for="businessAddress">Address</label>
            <textarea id="businessAddress" name="businessAddress" rows="3" class="${invalid('businessAddress').trim()}">${escapeHtml(current.businessAddress)}</textarea>
            ${fieldError('businessAddress')}
          </div>
          <div class="form-actions">
            <button class="btn" type="submit">${icon('check')} Save details</button>
            <span class="small muted">Your sign-in email stays ${escapeHtml(user.email)}.</span>
          </div>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h2>Logo</h2>
        <span class="small muted">PNG, JPEG or WebP, up to ${Math.round(LOGO_MAX_BYTES / 1024)} KB</span>
      </div>
      <div class="card-body">
        <div class="logo-row">
          <div class="logo-preview" id="logo-preview">
            ${
              hasLogo
                ? `<img src="/settings/logo?v=${Date.now()}" alt="Your logo" />`
                : `<span class="small muted">No logo yet</span>`
            }
          </div>
          <div style="flex:1;min-width:0">
            <form method="post" action="/settings/logo" enctype="application/x-www-form-urlencoded" id="logo-form">
              <input type="file" id="logo-file" accept="image/png,image/jpeg,image/webp" data-logo-input />
              <input type="hidden" name="logoDataUrl" id="logo-data-url" value="" />
              <p class="hint" style="margin:8px 0 12px">The logo prints at the top of the invoice and the PDF. It is stored with your account, so it survives a redeploy. Choosing a file needs JavaScript enabled in the browser.</p>
              <div class="form-actions">
                <button class="btn" type="submit" id="logo-submit">Save logo</button>
                ${
                  hasLogo
                    ? `<button class="btn btn-secondary" type="submit" form="logo-remove-form">Remove logo</button>`
                    : ''
                }
              </div>
            </form>
            <form method="post" action="/settings/logo/remove" id="logo-remove-form" data-confirm="Remove your logo from invoices?"></form>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="stack">
    <div class="card">
      <div class="card-head"><h2>Change password</h2></div>
      <div class="card-body">
        <form method="post" action="/settings/password" novalidate>
          <div class="field">
            <label for="currentPassword">Current password</label>
            <input id="currentPassword" name="currentPassword" type="password" autocomplete="current-password" required class="${invalid('currentPassword').trim()}" />
            ${fieldError('currentPassword')}
          </div>
          <div class="field">
            <label for="newPassword">New password</label>
            <input id="newPassword" name="newPassword" type="password" autocomplete="new-password" required placeholder="At least 8 characters" class="${invalid('newPassword').trim()}" />
            ${fieldError('newPassword')}
          </div>
          <div class="field">
            <label for="confirmPassword">Repeat the new password</label>
            <input id="confirmPassword" name="confirmPassword" type="password" autocomplete="new-password" required class="${invalid('confirmPassword').trim()}" />
            ${fieldError('confirmPassword')}
          </div>
          <button class="btn btn-block" type="submit">Update password</button>
          <p class="hint" style="margin-top:10px">Changing the password signs out every other device.</p>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h2>Account</h2></div>
      <div class="card-body">
        <dl class="meta-list">
          <div class="meta-row"><dt>Sign-in email</dt><dd>${escapeHtml(user.email)}</dd></div>
          <div class="meta-row"><dt>Currency</dt><dd>${escapeHtml(user.currency)}</dd></div>
        </dl>
        <p class="hint" style="margin-top:12px">Currency is set when the account is created and applies to new invoices.</p>
      </div>
    </div>
  </div>
</div>`;

  return layout({ title: 'Settings', user, active: 'settings', content, notice, error });
}
