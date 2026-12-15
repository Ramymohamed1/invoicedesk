import type { Request, Response } from 'express';
import { HttpError } from '../../lib/http';
import { logoBytes, parseLogoDataUrl } from '../../lib/logo';
import { toInvoiceLang } from '../../lib/i18n';
import { currentUser, setAuthCookie } from '../../middleware/auth';
import { signToken } from '../../lib/jwt';
import { toFieldErrors } from '../../middleware/validate';
import * as User from '../../models/user.model';
import { passwordSchema, profileSchema } from '../../validation/settings.schema';
import { settingsPage, type SettingsPageOptions } from '../../views/pages/settings';
import { flash, redirectWith, text } from './page-helpers';

function valuesFromBody(req: Request): NonNullable<SettingsPageOptions['values']> {
  const body = req.body as Record<string, unknown>;
  return {
    businessName: text(body.businessName),
    businessEmail: text(body.businessEmail),
    businessPhone: text(body.businessPhone),
    businessAddress: text(body.businessAddress),
    invoicePrefix: (text(body.invoicePrefix) || 'INV').toUpperCase(),
    taxRegistrationNumber: text(body.taxRegistrationNumber),
    invoiceLanguage: toInvoiceLang(text(body.invoiceLanguage)),
  };
}

export function show(req: Request, res: Response): void {
  const user = currentUser(req);
  const messages = flash(req);
  res.send(settingsPage({ user, notice: messages.notice, error: messages.error }));
}

export async function update(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const values = valuesFromBody(req);
  const parsed = profileSchema.safeParse(values);

  if (!parsed.success) {
    res.status(422).send(
      settingsPage({
        user,
        values,
        errors: toFieldErrors(parsed.error),
        error: 'Please fix the highlighted fields.',
      }),
    );
    return;
  }

  await User.updateProfile(user.id, parsed.data);
  redirectWith(res, '/settings', { notice: 'Business details saved. New invoices will use them.' });
}

export async function uploadLogo(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const body = req.body as Record<string, unknown>;
  const dataUrl = text(body.logoDataUrl);

  if (!dataUrl) {
    redirectWith(res, '/settings', { error: 'Choose an image first.' });
    return;
  }

  const parsed = parseLogoDataUrl(dataUrl);
  if (!parsed.ok) {
    redirectWith(res, '/settings', { error: parsed.error });
    return;
  }

  await User.setLogo(user.id, parsed.logo);
  redirectWith(res, '/settings', { notice: 'Logo saved. It now prints on your invoices.' });
}

export async function removeLogo(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  await User.clearLogo(user.id);
  redirectWith(res, '/settings', { notice: 'Logo removed.' });
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const body = req.body as Record<string, unknown>;
  const parsed = passwordSchema.safeParse({
    currentPassword: text(body.currentPassword),
    newPassword: text(body.newPassword),
    confirmPassword: text(body.confirmPassword),
  });

  if (!parsed.success) {
    res.status(422).send(
      settingsPage({
        user,
        errors: toFieldErrors(parsed.error),
        error: 'Please fix the highlighted fields.',
      }),
    );
    return;
  }

  try {
    const tokenVersion = await User.changePassword(user.id, parsed.data.currentPassword, parsed.data.newPassword);
    // The password change bumped the token version, which invalidated the
    // cookie this browser is holding. Mint a new one so the owner stays signed
    // in here while every other device is signed out.
    setAuthCookie(res, signToken(user.id, tokenVersion));
    redirectWith(res, '/settings', { notice: 'Password changed. Other devices are signed out.' });
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) {
      res.status(422).send(
        settingsPage({
          user,
          errors: [{ field: 'currentPassword', message: error.message }],
          error: 'Please fix the highlighted fields.',
        }),
      );
      return;
    }
    throw error;
  }
}

/** The owner's own logo, for the preview on the settings page. */
export async function serveLogo(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const logo = await User.findLogo(user.id);
  if (!logo) {
    res.status(404).type('text').send('No logo');
    return;
  }

  res.setHeader('Content-Type', logo.mimeType);
  res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
  res.send(logoBytes(logo.data));
}
