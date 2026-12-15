import { Router } from 'express';
import * as publicInvoice from '../controllers/pages/public.controller';

export const publicRouter = Router();

publicRouter.get('/:publicId', publicInvoice.show);
publicRouter.get('/:publicId/pdf', publicInvoice.downloadPdf);
publicRouter.post('/:publicId/pay', publicInvoice.pay);
