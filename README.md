# InvoiceDesk

An invoicing app for freelancers and small studios: keep a client list, build invoices
from line items, send a client a link they can open without an account, and download the
same invoice as a PDF.

![Dashboard](docs/dashboard.png)

## What it does

- Clients: create, edit, search, delete. A client that still has invoices cannot be deleted.
- Invoices: line items plus a tax rate, numbered per account (`INV-0001`, `INV-0002`, ...).
- Status: draft, sent, paid, and overdue applied automatically the day after the due date.
  Only drafts can be edited or deleted, so a sent invoice stays as the client saw it.
- Public page: `/i/:publicId` shows the invoice with your business details, no login needed,
  and the PDF download. The client can press "I have paid this invoice"; that only records a
  claim, and the invoice becomes paid when you confirm it. A link holder cannot settle an
  invoice on their own.
- Settings: edit your business name, phone, invoice email, address, invoice number prefix and
  tax registration number, upload a logo, choose the invoice document language, and change
  your password. All of it prints on the invoice and the PDF.
- Arabic documents: the public page and the PDF can be read in Arabic or English. Arabic is
  shaped and laid out right to left (see `src/lib/arabic.ts`, `src/lib/bidi.ts`), and the
  client can switch language on the page.
- Dashboard: outstanding, paid, overdue and draft totals, plus a status filter and a search box.

![Public invoice page](docs/public-invoice.png)

## Demo

Live: **https://invoicedesk-8ezx.onrender.com** (swap in your own URL after deploying, the
steps are in [DEPLOY.md](DEPLOY.md)). Open it and you are already inside a workspace: no
account, no sign-in.

In production the app runs in demo mode. The first page load creates a guest workspace,
fills it with three clients and three invoices, and puts a session cookie in the browser.
Each visitor gets their own rows, so two people using the demo at the same time never see
each other's invoices, and the **Reset demo data** button in the banner rebuilds only that
visitor's workspace. Guest workspaces nobody came back to are deleted after seven days.

`npm run db:seed` creates a separate showcase account (`demo@invoicedesk.dev` /
`demo1234`) with the same sample data. It owns the public invoice linked below, and a demo
visitor can never reach it: password sign-in is closed while demo mode is on.

Set `DEMO_MODE=false` to run InvoiceDesk as an ordinary app with real accounts. That is also
the default outside production, so `npm run dev` behaves as it always did.

A sample public invoice, no login needed:
<https://invoicedesk-8ezx.onrender.com/i/yN2_EMOvbb2g> (English) and
<https://invoicedesk-8ezx.onrender.com/i/yN2_EMOvbb2g?lang=ar> (Arabic).

The app runs on Render's free plan, so the first request after 15 idle minutes takes about a
minute to wake the instance.

## Stack

| Layer | Choice |
| --- | --- |
| Runtime | Node 20+, TypeScript |
| Web | Express 5, server rendered HTML with a little vanilla JS, Zod validation |
| Data | PostgreSQL 16, Prisma (migrations and seed) |
| Auth | JWT in an httpOnly cookie or a bearer token, bcrypt hashing |
| PDF | pdfkit |
| Tests | Vitest and Supertest against a real Postgres database |

## Project structure

The code is MVC: routes, controllers, models, views.

```
src/
  routes/        api.routes.ts, page.routes.ts, public.routes.ts
  controllers/   api/ returns JSON, pages/ returns HTML
  models/        Prisma queries and the business rules
  views/         layout, HTML page builders, PDF renderer
  validation/    Zod schemas for request bodies
  middleware/    auth, validation, rate limits, error handler
  lib/           money, dates, totals, jwt, password, http errors
```

- `routes/` maps a path and its middleware to a controller. Nothing else lives there.
- `controllers/` reads the request, calls a model, picks a view or a JSON body. No Prisma.
- `models/` owns every query and every rule: invoice numbering, totals, allowed status
  changes, the overdue sweep. Models never touch `req` or `res`.
- `views/` turns plain data into HTML or a PDF. Views never query the database.

A request, start to finish:

1. `GET /invoices/:id` matches in `routes/page.routes.ts` and runs `requirePageAuth`.
2. `controllers/pages/invoice.controller.ts` asks `models/invoice.model.ts` for the invoice.
3. The controller passes it to `views/pages/invoices.ts`, which returns an HTML string.
4. The controller sends it.

The JSON API under `/api/v1` follows the same path through `controllers/api`. Money is
stored in integer cents and every total comes from `lib/totals.ts`, so the page, the API
and the PDF cannot disagree. Every invoice query is scoped by `userId`, and the public page
is only reachable through a 72 bit random id.

## Running it locally

```bash
git clone https://github.com/Ramymohamed1/invoicedesk.git
cd invoicedesk
npm install
cp .env.example .env             # set JWT_SECRET
docker compose up -d             # Postgres 16 on localhost:5432
docker compose exec db createdb -U invoicedesk invoicedesk_test
npm run db:migrate
npm run db:seed
npm run dev                      # http://localhost:3000
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start with hot reload (tsx watch) |
| `npm run build` | Generate the Prisma client, compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm test` | Vitest suite against `TEST_DATABASE_URL` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:migrate` | Create and apply a migration in development |
| `npm run db:deploy` | Apply existing migrations, use this on a server |
| `npm run db:seed` | Seed the demo account |
| `npm run pdf:samples` | Render sample invoice PDFs (English, Arabic, mixed) to `/tmp/invoicedesk-samples` |

## Arabic in the PDF

PDFKit draws the characters it is given and nothing else: its built-in fonts cover
WinAnsi only, and it does no Arabic shaping and no bidirectional reordering. So the PDF
renderer does both itself, on the server, with no headless browser:

- `src/lib/arabic.ts` joins letters by replacing each one with the matching Arabic
  Presentation Form, and handles the lam-alef ligature and vowel marks. The tables it
  uses are generated from the Unicode Character Database by
  `scripts/generate-arabic-data.py` into `src/lib/arabic-data.ts`.
- `src/lib/bidi.ts` runs the Unicode Bidirectional Algorithm (`bidi-js`) to put the text
  in visual order and split it into runs, so numbers and Latin words keep their own
  direction and brackets mirror correctly.
- `src/views/pdf/pdf-text.ts` draws those runs, wrapping and aligning them inside the
  column they belong to.
- `assets/fonts/` holds a subset of Noto Naskh Arabic (regular and bold, ~70 KB each,
  SIL Open Font License, see `assets/fonts/OFL.txt`). It is only embedded when the
  invoice actually contains Arabic, so English invoices are unchanged.

Regenerate the font subsets with `scripts/subset-fonts.sh` and the tables with
`scripts/generate-arabic-data.py`; both are build-time steps, the results are committed.


## API

JSON, under `/api/v1`. Use the `id_token` cookie from login, or a bearer token.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/auth/register` | Create an account, returns `{ user, token }` |
| POST | `/auth/login` | Sign in, returns `{ user, token }` |
| GET | `/auth/me` | Current user |
| GET | `/clients?q=` | List or search clients |
| POST | `/clients` | Create a client |
| GET | `/clients/:id` | One client |
| PUT | `/clients/:id` | Update a client |
| DELETE | `/clients/:id` | Delete a client with no invoices |
| GET | `/invoices?status=&q=&page=` | List invoices, refreshes overdue first |
| POST | `/invoices` | Create a draft invoice |
| GET | `/invoices/:id` | One invoice with client and items |
| PUT | `/invoices/:id` | Replace a draft invoice |
| POST | `/invoices/:id/status` | `{ "status": "SENT" }` or `{ "status": "PAID" }` |
| DELETE | `/invoices/:id` | Delete a draft invoice |
| GET | `/invoices/:id/pdf` | Download the PDF |
| GET | `/dashboard` | Totals, counts, client count |

No authentication on `/i/:publicId`, `/i/:publicId/pdf` and `POST /i/:publicId/pay`.

`POST /invoices` body:

```json
{
  "clientId": "clx...",
  "issueDate": "2026-03-01",
  "dueDate": "2026-03-15",
  "taxRate": 10,
  "notes": "Payment within 14 days.",
  "items": [
    { "description": "Backend development", "quantity": 10, "unitPrice": 50 },
    { "description": "Deployment", "quantity": 1, "unitPrice": 200 }
  ]
}
```

## Tests

`npm test` runs 61 tests across five files: registration and login, invoice creation,
numbering, totals and tax, draft only editing, status transitions, overdue detection,
tenant isolation, the public page, the pay action and the PDF response. The PDF suite
also covers the Arabic path: letter joining, right-to-left ordering, numbers and
brackets, the embedded font, and a long Arabic name wrapping inside its column.

## License

MIT. See [LICENSE](LICENSE).
