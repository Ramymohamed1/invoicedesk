# Deploying InvoiceDesk for free

InvoiceDesk needs two things: a Node process (it renders HTML on the server, so it
cannot run on static hosting like GitHub Pages) and a PostgreSQL database.
The free combination that works well is **Render** for the app and **Neon** for the database.

Checked December 2026:

- Render's Free web service: 512 MB RAM, spins down after 15 minutes of no traffic and
  takes about a minute to wake. Free Render Postgres databases expire after 30 days,
  which is why the database lives on Neon instead.
  (https://render.com/docs/free)
- Neon's Free plan: 100 projects, 1 GB storage per project, compute scales to zero when
  idle. (https://neon.com/docs/introduction/plans)

## 1. Create the database (Neon, free)

1. Sign up at https://neon.com and create a project in the region closest to your users.
2. Copy the **direct** connection string (not the pooled one). It looks like
   `postgresql://user:password@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`.
3. From your machine, create the tables and the demo data:

```bash
export DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require"
npm run db:deploy     # applies prisma/migrations
npm run db:seed       # demo account + 3 invoices
```

## 2. Create the web service (Render, free)

1. Push the repo to GitHub first.
2. In Render: **New > Web Service**, connect the repository.
3. Settings:
   - Language: **Node**
   - Build Command: `npm ci && npm run build && npm run db:deploy`
   - Start Command: `npm start`
   - Instance Type: **Free**
4. Environment variables:

| Key | Value |
| --- | --- |
| `DATABASE_URL` | the Neon direct connection string |
| `JWT_SECRET` | a long random string: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `NODE_ENV` | `production` |
| `APP_URL` | `https://<your-service>.onrender.com` |

Do not set `PORT`; Render provides it and the app reads `process.env.PORT`.

5. Deploy. When the build finishes, open the URL and sign in with
   `demo@invoicedesk.dev` / `demo1234`.

## 3. Things worth knowing

- **Demo mode.** A production deploy is a public demo by default: each visitor gets a guest
  workspace with sample data and a reset button, and sign-in is closed, so the seeded
  showcase account stays out of reach. Set `DEMO_MODE=false` to run it as a normal app with
  real accounts. Nothing else changes: the same build and start commands work either way.
- **Cold starts.** The free service sleeps after 15 idle minutes. The first request
  afterwards takes about a minute. Put a note next to the demo link so a visitor does
  not think the app is broken, or keep it warm with a free uptime pinger.
- **Re-seeding.** `npm run db:seed` is safe to run again; it rebuilds the demo account's
  clients and invoices.
- **Arabic invoices.** The PDF renderer shapes and reorders Arabic itself with PDFKit and a
  70 KB font subset in `assets/fonts/`, so no extra service or headless browser is needed and
  the free 512 MB instance has plenty of room. Keep `assets/fonts/` in the repository: the
  renderer reads it from the project root at runtime.
- **Migrations on deploy.** `npm run db:deploy` in the build command applies any new
  migration before the new version starts.
- **Custom domain.** Render free web services support custom domains and TLS.
- **Alternative hosts.** Fly.io, Koyeb and Railway all run this unchanged: the only
  requirements are `npm run build`, `npm start` and the same four environment variables.
