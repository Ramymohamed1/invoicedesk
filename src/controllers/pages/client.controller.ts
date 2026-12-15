import type { Request, Response } from 'express';
import { pathParam } from '../../lib/request';
import { HttpError } from '../../lib/http';
import { currentUser } from '../../middleware/auth';
import { toFieldErrors } from '../../middleware/validate';
import * as Client from '../../models/client.model';
import { clientSchema } from '../../validation/client.schema';
import { clientFormPage, clientsPage, type ClientFormValues } from '../../views/pages/clients';
import { flash, redirectWith, text } from './page-helpers';

function valuesFromBody(req: Request): ClientFormValues {
  return {
    name: text(req.body.name),
    company: text(req.body.company),
    email: text(req.body.email),
    address: text(req.body.address),
    notes: text(req.body.notes),
  };
}

export async function index(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const search = text(req.query.q).trim();
  const clients = await Client.list(user.id, search || undefined);
  const messages = flash(req);

  res.send(clientsPage({ user, clients, search, notice: messages.notice, error: messages.error }));
}

export function createForm(req: Request, res: Response): void {
  const user = currentUser(req);
  res.send(
    clientFormPage({
      user,
      mode: 'create',
      values: { name: '', company: '', email: '', address: '', notes: '' },
      error: flash(req).error,
    }),
  );
}

export async function create(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const parsed = clientSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(422).send(
      clientFormPage({
        user,
        mode: 'create',
        values: valuesFromBody(req),
        errors: toFieldErrors(parsed.error),
        error: 'Please fix the highlighted fields.',
      }),
    );
    return;
  }

  const client = await Client.create(user.id, parsed.data);
  redirectWith(res, '/clients', { notice: `${client.name} added to your clients.` });
}

export async function editForm(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const client = await Client.findById(user.id, pathParam(req.params.id));
  const values: ClientFormValues = {
    name: client.name,
    company: client.company ?? '',
    email: client.email ?? '',
    address: client.address ?? '',
    notes: client.notes ?? '',
  };

  res.send(clientFormPage({ user, mode: 'edit', clientId: client.id, values, error: flash(req).error }));
}

export async function update(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  const parsed = clientSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(422).send(
      clientFormPage({
        user,
        mode: 'edit',
        clientId: pathParam(req.params.id),
        values: valuesFromBody(req),
        errors: toFieldErrors(parsed.error),
        error: 'Please fix the highlighted fields.',
      }),
    );
    return;
  }

  const client = await Client.update(user.id, pathParam(req.params.id), parsed.data);
  redirectWith(res, '/clients', { notice: `${client.name} updated.` });
}

export async function destroy(req: Request, res: Response): Promise<void> {
  const user = currentUser(req);
  try {
    await Client.remove(user.id, pathParam(req.params.id));
    redirectWith(res, '/clients', { notice: 'Client deleted.' });
  } catch (error) {
    if (error instanceof HttpError) {
      redirectWith(res, '/clients', { error: error.message });
      return;
    }
    throw error;
  }
}
