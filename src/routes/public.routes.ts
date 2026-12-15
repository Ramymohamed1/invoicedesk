import { Router } from 'express';
import * as publicInvoice from '../controllers/pages/public.controller';

export const publicRouter = Router();

publicRouter.get('/:publicId', publicInvoice.show);
publicRouter.get('/:publicId/pdf', publicInvoice.downloadPdf);
publicRouter.get('/:publicId/logo', publicInvoice.logo);
publicRouter.post('/:publicId/claim', publicInvoice.claim);
