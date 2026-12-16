import { Router } from 'express';
import * as auth from '../controllers/pages/auth.controller';
import * as clients from '../controllers/pages/client.controller';
import * as dashboard from '../controllers/pages/dashboard.controller';
import * as demo from '../controllers/pages/demo.controller';
import * as home from '../controllers/pages/home.controller';
import * as invoices from '../controllers/pages/invoice.controller';
import * as settings from '../controllers/pages/settings.controller';
import { requirePageAuth } from '../middleware/auth';

export const pageRouter = Router();

pageRouter.get('/', home.start);

pageRouter.get('/login', auth.showLogin);
pageRouter.post('/login', auth.login);
pageRouter.get('/register', auth.showRegister);
pageRouter.post('/register', auth.register);
pageRouter.post('/logout', auth.logout);

// Rebuilds the visitor's own demo workspace. Only a guest session can use it.
pageRouter.post('/demo/reset', requirePageAuth, demo.reset);

pageRouter.get('/dashboard', requirePageAuth, dashboard.show);

pageRouter.get('/settings', requirePageAuth, settings.show);
pageRouter.post('/settings', requirePageAuth, settings.update);
pageRouter.get('/settings/logo', requirePageAuth, settings.serveLogo);
pageRouter.post('/settings/logo', requirePageAuth, settings.uploadLogo);
pageRouter.post('/settings/logo/remove', requirePageAuth, settings.removeLogo);
pageRouter.post('/settings/password', requirePageAuth, settings.changePassword);

pageRouter.get('/clients', requirePageAuth, clients.index);
pageRouter.get('/clients/new', requirePageAuth, clients.createForm);
pageRouter.post('/clients', requirePageAuth, clients.create);
pageRouter.get('/clients/:id/edit', requirePageAuth, clients.editForm);
pageRouter.post('/clients/:id', requirePageAuth, clients.update);
pageRouter.post('/clients/:id/delete', requirePageAuth, clients.destroy);

pageRouter.get('/invoices', invoices.index);
pageRouter.get('/invoices/new', requirePageAuth, invoices.createForm);
pageRouter.post('/invoices', requirePageAuth, invoices.create);
pageRouter.get('/invoices/:id', requirePageAuth, invoices.show);
pageRouter.get('/invoices/:id/edit', requirePageAuth, invoices.editForm);
pageRouter.post('/invoices/:id', requirePageAuth, invoices.update);
pageRouter.post('/invoices/:id/status', requirePageAuth, invoices.setStatus);
pageRouter.post('/invoices/:id/claim/confirm', requirePageAuth, invoices.confirmPayment);
pageRouter.post('/invoices/:id/claim/dismiss', requirePageAuth, invoices.dismissClaim);
pageRouter.post('/invoices/:id/delete', requirePageAuth, invoices.destroy);
pageRouter.get('/invoices/:id/pdf', requirePageAuth, invoices.downloadPdf);
