/**
 * The OpenAPI description of InvoiceDesk's HTTP API.
 *
 * It is written by hand next to the routes it describes and is served at
 * /api/v1/openapi.json; the Swagger UI page at /docs reads it. The demo paths
 * are public and read-only so a visitor can try the API without an account;
 * everything under /auth, /clients, /invoices and /dashboard needs the bearer
 * token that POST /api/v1/auth/login returns (and this deployment is a demo, so
 * sign-in there answers 403 by design).
 */

const money = {
  type: 'integer',
  description: 'Amount in the smallest currency unit (cents), never a float.',
  example: 173800,
} as const;

const errorSchema = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'Invoice not found' },
        details: { type: 'object', additionalProperties: true },
      },
      required: ['message'],
    },
  },
  required: ['error'],
} as const;

const clientSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', example: 'cmxrq4c2g000tbv1ugqhvlg57' },
    name: { type: 'string', example: 'Omar Haddad' },
    company: { type: 'string', nullable: true, example: 'Cedar & Co' },
    email: { type: 'string', nullable: true, example: 'omar@cedarandco.com' },
    address: { type: 'string', nullable: true, example: 'Apt 4, 22 Baghdad Street\nCairo, Egypt' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'name'],
} as const;

const invoiceItemSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    description: { type: 'string', example: 'NestJS orders module (CRUD, validation, Prisma migrations)' },
    quantity: { type: 'number', example: 24 },
    unitPriceCents: money,
    amountCents: money,
    position: { type: 'integer', example: 0 },
  },
} as const;

const invoiceSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', example: 'cmxrq4cbv000ybv1uzbqbic7t' },
    number: { type: 'string', example: 'INV-0002' },
    status: { type: 'string', enum: ['DRAFT', 'SENT', 'PAID', 'OVERDUE'], example: 'SENT' },
    issueDate: { type: 'string', format: 'date', example: '2026-11-29' },
    dueDate: { type: 'string', format: 'date', example: '2026-12-23' },
    currency: { type: 'string', example: 'USD' },
    taxRate: { type: 'number', example: 10 },
    subtotalCents: money,
    taxCents: money,
    totalCents: money,
    notes: { type: 'string', nullable: true },
    sentAt: { type: 'string', format: 'date-time', nullable: true },
    paidAt: { type: 'string', format: 'date-time', nullable: true },
    publicUrl: { type: 'string', description: 'The shareable link a client opens.', example: 'https://invoicedesk-8ezx.onrender.com/i/abc123' },
    client: clientSchema,
    items: { type: 'array', items: invoiceItemSchema },
  },
  required: ['id', 'number', 'status', 'totalCents'],
} as const;

export const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'InvoiceDesk API',
    version: '1.0.0',
    description: [
      'REST API for InvoiceDesk, an invoicing app for freelancers: clients, line-item invoices,',
      'shareable public invoice links and PDF export.',
      '',
      'This deployment is a public demo, so two kinds of endpoint live side by side:',
      '',
      '- **Demo (read-only, no account):** `/api/v1/demo/*` reads the seeded sample workspace.',
      '  Press *Try it out* on any of them and it answers with the sample clients and invoices.',
      '- **Account (bearer token):** `/api/v1/clients`, `/api/v1/invoices` and `/api/v1/dashboard`',
      '  need the JWT that `POST /api/v1/auth/login` returns. In demo mode accounts are closed,',
      '  so those routes answer 401 without a token and sign-in answers 403 by design.',
      '',
      'Money is always an integer number of cents. Errors come back as `{ "error": { "message": "..." } }`.',
    ].join('\n'),
  },
  servers: [{ url: '/', description: 'This deployment' }],
  tags: [
    { name: 'Demo', description: 'Public, read-only sample data. No account needed.' },
    { name: 'Auth', description: 'Sign in and read the current account.' },
    { name: 'Clients', description: 'The freelancer’s clients. Requires a bearer token.' },
    { name: 'Invoices', description: 'Line-item invoices. Requires a bearer token.' },
    { name: 'Dashboard', description: 'Totals for the account. Requires a bearer token.' },
    { name: 'System', description: 'Liveness.' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Liveness probe',
        operationId: 'health',
        responses: {
          200: {
            description: 'The process is up.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'ok' },
                    uptime: { type: 'number', example: 112.4 },
                    demoMode: { type: 'boolean', example: true },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/demo/summary': {
      get: {
        tags: ['Demo'],
        summary: 'Totals for the sample workspace',
        operationId: 'demoSummary',
        responses: {
          200: {
            description: 'Counts and money totals across the sample invoices.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: {
                      type: 'object',
                      properties: {
                        clients: { type: 'integer', example: 3 },
                        invoices: { type: 'integer', example: 3 },
                        byStatus: {
                          type: 'object',
                          properties: {
                            DRAFT: { type: 'integer', example: 0 },
                            SENT: { type: 'integer', example: 1 },
                            PAID: { type: 'integer', example: 1 },
                            OVERDUE: { type: 'integer', example: 1 },
                          },
                        },
                        outstandingCents: money,
                        paidCents: money,
                        currency: { type: 'string', example: 'USD' },
                      },
                    },
                    meta: { type: 'object', additionalProperties: true },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/demo/clients': {
      get: {
        tags: ['Demo'],
        summary: 'Sample clients',
        operationId: 'demoClients',
        responses: {
          200: {
            description: 'The clients of the sample workspace. Internal notes are left out.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: { type: 'array', items: clientSchema },
                    meta: { type: 'object', additionalProperties: true },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/demo/invoices': {
      get: {
        tags: ['Demo'],
        summary: 'Sample invoices',
        operationId: 'demoInvoices',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } },
        ],
        responses: {
          200: {
            description: 'A page of sample invoices with their client and line items.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: { type: 'array', items: invoiceSchema },
                    meta: {
                      type: 'object',
                      properties: {
                        workspace: { type: 'string', example: 'demo' },
                        total: { type: 'integer', example: 3 },
                        page: { type: 'integer', example: 1 },
                        pageSize: { type: 'integer', example: 20 },
                        totalPages: { type: 'integer', example: 1 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/demo/invoices/{number}': {
      get: {
        tags: ['Demo'],
        summary: 'One sample invoice by its number',
        operationId: 'demoInvoiceByNumber',
        parameters: [
          { name: 'number', in: 'path', required: true, schema: { type: 'string' }, example: 'INV-0002' },
        ],
        responses: {
          200: {
            description: 'The invoice, its client and its line items.',
            content: { 'application/json': { schema: { type: 'object', properties: { data: invoiceSchema } } } },
          },
          404: {
            description: 'No invoice with that number in the sample workspace.',
            content: { 'application/json': { schema: errorSchema } },
          },
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in and receive a bearer token',
        operationId: 'login',
        description: 'Closed on this demo deployment (403). A normal deployment returns a JWT valid for the token lifetime.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', format: 'password' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Signed in.', content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'object', properties: { token: { type: 'string' }, user: { type: 'object', additionalProperties: true } } } } } } } },
          401: { description: 'Wrong email or password.', content: { 'application/json': { schema: errorSchema } } },
          403: { description: 'Accounts are closed on this demo deployment.', content: { 'application/json': { schema: errorSchema } } },
          429: { description: 'Too many attempts.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'The signed-in account',
        operationId: 'me',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'The account behind the token.' },
          401: { description: 'Missing or expired token.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
    },
    '/api/v1/clients': {
      get: {
        tags: ['Clients'],
        summary: 'List clients',
        operationId: 'listClients',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'q', in: 'query', schema: { type: 'string' }, description: 'Search by name or company.' }],
        responses: {
          200: { description: 'The account’s clients.', content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'array', items: clientSchema } } } } } },
          401: { description: 'Missing or expired token.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
      post: {
        tags: ['Clients'],
        summary: 'Create a client',
        operationId: 'createClient',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: {
                  name: { type: 'string' },
                  company: { type: 'string' },
                  email: { type: 'string', format: 'email' },
                  address: { type: 'string' },
                  notes: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Created.', content: { 'application/json': { schema: { type: 'object', properties: { data: clientSchema } } } } },
          401: { description: 'Missing or expired token.', content: { 'application/json': { schema: errorSchema } } },
          422: { description: 'Validation failed.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
    },
    '/api/v1/clients/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      get: {
        tags: ['Clients'],
        summary: 'One client',
        operationId: 'showClient',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'The client.', content: { 'application/json': { schema: { type: 'object', properties: { data: clientSchema } } } } },
          404: { description: 'Not found for this account.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
      put: {
        tags: ['Clients'],
        summary: 'Update a client',
        operationId: 'updateClient',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Updated.', content: { 'application/json': { schema: { type: 'object', properties: { data: clientSchema } } } } },
          404: { description: 'Not found for this account.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
      delete: {
        tags: ['Clients'],
        summary: 'Delete a client',
        operationId: 'deleteClient',
        security: [{ bearerAuth: [] }],
        responses: {
          204: { description: 'Deleted.' },
          404: { description: 'Not found for this account.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
    },
    '/api/v1/invoices': {
      get: {
        tags: ['Invoices'],
        summary: 'List invoices',
        operationId: 'listInvoices',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'ALL'] } },
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Search by number, client name or company.' },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } },
        ],
        responses: {
          200: { description: 'A page of invoices.', content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'array', items: invoiceSchema }, meta: { type: 'object', additionalProperties: true } } } } } },
          401: { description: 'Missing or expired token.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
      post: {
        tags: ['Invoices'],
        summary: 'Create an invoice',
        operationId: 'createInvoice',
        security: [{ bearerAuth: [] }],
        responses: {
          201: { description: 'Created.', content: { 'application/json': { schema: { type: 'object', properties: { data: invoiceSchema } } } } },
          401: { description: 'Missing or expired token.', content: { 'application/json': { schema: errorSchema } } },
          422: { description: 'Validation failed.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
    },
    '/api/v1/invoices/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      get: {
        tags: ['Invoices'],
        summary: 'One invoice',
        operationId: 'showInvoice',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'The invoice.', content: { 'application/json': { schema: { type: 'object', properties: { data: invoiceSchema } } } } },
          404: { description: 'Not found for this account.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
      put: {
        tags: ['Invoices'],
        summary: 'Update an invoice',
        operationId: 'updateInvoice',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Updated.', content: { 'application/json': { schema: { type: 'object', properties: { data: invoiceSchema } } } } },
          404: { description: 'Not found for this account.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
      delete: {
        tags: ['Invoices'],
        summary: 'Delete an invoice',
        operationId: 'deleteInvoice',
        security: [{ bearerAuth: [] }],
        responses: {
          204: { description: 'Deleted.' },
          404: { description: 'Not found for this account.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
    },
    '/api/v1/invoices/{id}/status': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      post: {
        tags: ['Invoices'],
        summary: 'Move an invoice to another status',
        operationId: 'setInvoiceStatus',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: { status: { type: 'string', enum: ['DRAFT', 'SENT', 'PAID', 'OVERDUE'] } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Updated.', content: { 'application/json': { schema: { type: 'object', properties: { data: invoiceSchema } } } } },
          404: { description: 'Not found for this account.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
    },
    '/api/v1/invoices/{id}/pdf': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      get: {
        tags: ['Invoices'],
        summary: 'Download the invoice as a PDF',
        operationId: 'invoicePdf',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'The rendered PDF.', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
          404: { description: 'Not found for this account.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
    },
    '/api/v1/dashboard': {
      get: {
        tags: ['Dashboard'],
        summary: 'Totals for the account',
        operationId: 'dashboard',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Outstanding, paid, overdue and draft totals.' },
          401: { description: 'Missing or expired token.', content: { 'application/json': { schema: errorSchema } } },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Send `Authorization: Bearer <token>` with the token from POST /api/v1/auth/login.',
      },
    },
  },
} as const;
