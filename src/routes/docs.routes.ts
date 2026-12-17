import { Router } from 'express';
import { openapiSpec } from '../docs/openapi';

/**
 * The API documentation.
 *
 * Swagger UI is served from /public/swagger rather than a CDN so the page keeps
 * the app's Content-Security-Policy intact: no third-party script runs on this
 * origin, and the page works with the network locked down.
 */
export const docsRouter = Router();

docsRouter.get('/openapi.json', (_req, res) => {
  res.type('application/json').send(JSON.stringify(openapiSpec));
});

docsRouter.get('/', (_req, res) => {
  res.type('html').send(page());
});

function page(): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>InvoiceDesk API — documentation</title>
    <link rel="stylesheet" href="/swagger/swagger-ui.css" />
    <style>
      body { margin: 0; background: #f7f7fb; }
      .topbar {
        display: flex; align-items: center; justify-content: space-between;
        gap: 16px; padding: 14px 22px; background: #1f1b3a; color: #fff;
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
      }
      .topbar strong { font-size: 15px; letter-spacing: 0.2px; }
      .topbar a { color: #cfc8ff; text-decoration: none; font-size: 14px; }
      .topbar a:hover { text-decoration: underline; }
      .swagger-ui .topbar { display: none; }
      .swagger-ui { font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
      #swagger-ui { padding: 8px 22px 40px; }
    </style>
  </head>
  <body>
    <div class="topbar">
      <strong>InvoiceDesk API v1</strong>
      <a href="/">← Back to the app</a>
    </div>
    <div id="swagger-ui"></div>
    <script src="/swagger/swagger-ui-bundle.js"></script>
    <script src="/swagger/swagger-init.js"></script>
  </body>
</html>`;
}
