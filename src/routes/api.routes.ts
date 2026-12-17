import { Router } from 'express';
import * as auth from '../controllers/api/auth.controller';
import * as demo from '../controllers/api/demo.controller';
import * as clients from '../controllers/api/client.controller';
import * as dashboard from '../controllers/api/dashboard.controller';
import * as invoices from '../controllers/api/invoice.controller';
import { openapiSpec } from '../docs/openapi';
import { requireApiAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { loginSchema, registerSchema } from '../validation/auth.schema';
import { clientSchema } from '../validation/client.schema';
import { invoiceInputSchema, invoiceStatusSchema } from '../validation/invoice.schema';

export const apiRouter = Router();

// The spec that the Swagger UI page at /docs renders.
apiRouter.get('/openapi.json', (_req, res) => {
  res.json(openapiSpec);
});

// Read-only sample data, so the documentation can be tried without an account.
// Nothing here writes, and nothing here can reach a visitor's workspace.
apiRouter.get('/demo/summary', demo.summary);
apiRouter.get('/demo/clients', demo.clients);
apiRouter.get('/demo/invoices', demo.invoices);
apiRouter.get('/demo/invoices/:number', demo.invoiceByNumber);

apiRouter.post('/auth/register', validateBody(registerSchema), auth.register);
apiRouter.post('/auth/login', validateBody(loginSchema), auth.login);
apiRouter.get('/auth/me', requireApiAuth, auth.me);

apiRouter.get('/clients', requireApiAuth, clients.index);
apiRouter.post('/clients', requireApiAuth, validateBody(clientSchema), clients.create);
apiRouter.get('/clients/:id', requireApiAuth, clients.show);
apiRouter.put('/clients/:id', requireApiAuth, validateBody(clientSchema), clients.update);
apiRouter.delete('/clients/:id', requireApiAuth, clients.destroy);

apiRouter.get('/invoices', requireApiAuth, invoices.index);
apiRouter.post('/invoices', requireApiAuth, validateBody(invoiceInputSchema), invoices.create);
apiRouter.get('/invoices/:id', requireApiAuth, invoices.show);
apiRouter.put('/invoices/:id', requireApiAuth, validateBody(invoiceInputSchema), invoices.update);
apiRouter.post('/invoices/:id/status', requireApiAuth, validateBody(invoiceStatusSchema), invoices.setStatus);
apiRouter.delete('/invoices/:id', requireApiAuth, invoices.destroy);
apiRouter.get('/invoices/:id/pdf', requireApiAuth, invoices.downloadPdf);

apiRouter.get('/dashboard', requireApiAuth, dashboard.summary);
