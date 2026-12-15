import type { AuthUser } from '../../models/user.model';
import { escapeHtml, layout } from '../layout';

export interface ErrorPageOptions {
  status: number;
  title: string;
  message: string;
  user?: AuthUser | null;
}

export function errorPage({ status, title, message, user }: ErrorPageOptions): string {
  const content = `
<div class="error-wrap">
  <div class="error-card">
    <div class="error-code">${status}</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <a class="btn" href="${user ? '/dashboard' : '/login'}">${user ? 'Back to dashboard' : 'Go to sign in'}</a>
  </div>
</div>`;

  if (user) return layout({ title, user, active: 'dashboard', content });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${escapeHtml(title)} · InvoiceDesk</title><link rel="stylesheet" href="/styles.css" /></head>
<body>${content}</body></html>`;
}
