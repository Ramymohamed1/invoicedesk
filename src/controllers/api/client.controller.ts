import type { Request, Response } from 'express';
import { pathParam, queryText } from '../../lib/request';
import { currentUser } from '../../middleware/auth';
import * as Client from '../../models/client.model';
import type { ClientInput } from '../../validation/client.schema';

export async function index(req: Request, res: Response): Promise<void> {
  const clients = await Client.list(currentUser(req).id, queryText(req.query.q));
  res.json({ data: clients });
}

export async function create(req: Request, res: Response): Promise<void> {
  const client = await Client.create(currentUser(req).id, req.body as ClientInput);
  res.status(201).json({ data: client });
}

export async function show(req: Request, res: Response): Promise<void> {
  const client = await Client.findById(currentUser(req).id, pathParam(req.params.id));
  res.json({ data: client });
}

export async function update(req: Request, res: Response): Promise<void> {
  const client = await Client.update(currentUser(req).id, pathParam(req.params.id), req.body as ClientInput);
  res.json({ data: client });
}

export async function destroy(req: Request, res: Response): Promise<void> {
  await Client.remove(currentUser(req).id, pathParam(req.params.id));
  res.status(204).send();
}
