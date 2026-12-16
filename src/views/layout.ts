import { isGuestEmail } from '../lib/demo';
import type { AuthUser } from '../models/user.model';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

export function statusBadge(status: string): string {
  const key = status.toLowerCase();
  const label = status.charAt(0) + status.slice(1).toLowerCase();
  return `<span class="badge badge-${key}">${label}</span>`;
}

const ICONS: Record<string, string> = {
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3v5h5"/><path d="M19 21H5a1 1 0 01-1-1V4a1 1 0 011-1h9l5 5v12a1 1 0 01-1 1z"/><path d="M9 13h6M9 17h4"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13A4 4 0 0119 7a4 4 0 01-3 3.87"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M4 21h16"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 007.07 0l2.12-2.12a5 5 0 00-7.07-7.07L10.7 5.23"/><path d="M14 11a5 5 0 00-7.07 0L4.8 13.12a5 5 0 007.07 7.07l1.42-1.42"/></svg>',
  cog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M11 18l-6-6 6-6"/></svg>',
};

export function icon(name: keyof typeof ICONS | string): string {
  return ICONS[name] ?? '';
}

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%234f46e5'/%3E%3Ctext x='32' y='43' font-family='Helvetica,Arial' font-size='26' font-weight='bold' fill='white' text-anchor='middle'%3EID%3C/text%3E%3C/svg%3E";

export function banner(options: { notice?: string | null; error?: string | null }): string {
  const parts: string[] = [];
  if (options.error) parts.push(`<div class="banner banner-error">${escapeHtml(options.error)}</div>`);
  if (options.notice) parts.push(`<div class="banner banner-notice">${escapeHtml(options.notice)}</div>`);
  return parts.join('');
}

/**
 * Shown above every page of a demo workspace, so a visitor knows the data is
 * theirs alone and can put it back the way it was.
 */
function demoBar(): string {
  return `<div class="demo-bar">
  <p><strong>Demo workspace.</strong> This one is yours alone: create, edit and delete anything, and no other visitor can see it.</p>
  <form method="post" action="/demo/reset">
    <button type="submit" class="btn btn-secondary btn-sm">Reset demo data</button>
  </form>
</div>`;
}

function head(title: string, extraClass = ''): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)} · InvoiceDesk</title>
<link rel="stylesheet" href="/styles.css" />
<link rel="icon" href="${FAVICON}" />
</head>
<body class="${extraClass}">`;
}

export interface LayoutOptions {
  title: string;
  user: AuthUser;
  active: 'dashboard' | 'new' | 'clients' | 'settings';
  content: string;
  notice?: string | null;
  error?: string | null;
}

export function layout({ title, user, active, content, notice, error }: LayoutOptions): string {
  const initials = user.businessName.trim().slice(0, 1).toUpperCase() || 'I';
  // A demo visitor works in a workspace that was made for them; the address on
  // it is generated, so it is shown as what it is rather than as an email.
  const guest = isGuestEmail(user.email);
  const navLink = (key: LayoutOptions['active'], href: string, iconName: string, label: string) =>
    `<a class="nav-link${active === key ? ' active' : ''}" href="${href}">${icon(iconName)} ${label}</a>`;

  return `${head(title)}
<div class="shell">
  <aside class="sidebar">
    <a class="brand" href="/dashboard">
      <span class="brand-mark">ID</span>
      <span class="brand-name">InvoiceDesk<span>Invoicing</span></span>
    </a>
    <nav class="nav">
      <div class="nav-label">Workspace</div>
      ${navLink('dashboard', '/dashboard', 'grid', 'Dashboard')}
      ${navLink('new', '/invoices/new', 'file', 'New invoice')}
      ${navLink('clients', '/clients', 'users', 'Clients')}
      ${navLink('settings', '/settings', 'cog', 'Settings')}
    </nav>
    <div class="sidebar-foot">
      <div class="account">
        <span class="avatar">${escapeHtml(initials)}</span>
        <div class="account-text">
          <strong>${escapeHtml(user.businessName)}</strong>
          <span>${guest ? 'Demo workspace' : escapeHtml(user.email)}</span>
        </div>
      </div>
      ${
        guest
          ? ''
          : `<form method="post" action="/logout">
        <button type="submit" class="link">Sign out</button>
      </form>`
      }
    </div>
  </aside>
  <main class="main">
    <div class="container">
      ${guest ? demoBar() : ''}
      ${banner({ notice, error })}
      ${content}
    </div>
  </main>
</div>
<script src="/app.js" defer></script>
</body>
</html>`;
}

export function authLayout(title: string, content: string): string {
  return `${head(title)}
<div class="auth-wrap">
  <aside class="auth-aside">
    <div>
      <div class="brand" style="padding:0">
        <span class="brand-mark">ID</span>
        <span class="brand-name" style="color:#fff">InvoiceDesk</span>
      </div>
    </div>
    <div>
      <h2>Invoices for small studios.</h2>
      <p>Keep your clients in one place, send a link the client can open without an account,
      and see what is still unpaid.</p>
      <ul>
        <li>${icon('check')}<span>A public invoice page with no login for the client</span></li>
        <li>${icon('check')}<span>A PDF that matches the page</span></li>
        <li>${icon('check')}<span>Overdue invoices flagged for you</span></li>
      </ul>
    </div>
    <p class="small" style="color:#c7d2fe">Built with Node, Express, Prisma and PostgreSQL.</p>
  </aside>
  <main class="auth-main">
    <div class="auth-card">
      <div class="auth-brand">
        <span class="brand-mark">ID</span>
        <span class="brand-name">InvoiceDesk</span>
      </div>
      ${content}
    </div>
  </main>
</div>
</body>
</html>`;
}
