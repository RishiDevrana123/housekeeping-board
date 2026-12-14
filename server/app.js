import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAiClient } from './ai.js';
import { createRoutes } from './routes.js';
import { openStore } from './store.js';
import { HttpError } from './errors.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp({
  dbFile = process.env.DB_FILE || path.join(here, 'data', 'db.json'),
  ai = createAiClient(),
  now = () => new Date(),
  log = process.env.NODE_ENV !== 'test',
} = {}) {
  const store = openStore({ file: dbFile });

  // If the process stopped while the AI was thinking, hand that request to staff.
  let recovered = 0;
  for (const request of store.state.requests || []) {
    if (request.status === 'pending') {
      request.status = 'needs_review';
      request.reason = 'The AI never finished reading this. Please check it.';
      recovered += 1;
    }
  }
  if (recovered) {
    store.save();
    console.warn(`[store] moved ${recovered} unfinished request(s) to review`);
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (!log) return next();
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      if (!req.path.startsWith('/api')) return;
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`);
    });
    next();
  });

  app.use('/api', createRoutes({ store, ai, now }));

  app.use('/api', (req, res) => {
    res.status(404).json({
      error: { code: 'not_found', message: `No API route for ${req.method} ${req.path}.` },
    });
  });

  const publicDir = path.join(here, 'public');
  const hasBuild = fs.existsSync(path.join(publicDir, 'index.html'));

  if (hasBuild) {
    app.use(
      express.static(publicDir, {
        index: false,
        setHeaders(res, filePath) {
          // Hashed assets can be cached for a year; the shell never is.
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(publicDir, 'index.html'));
    });
  } else {
    app.get('/', (req, res) => {
      res
        .status(200)
        .type('text/plain')
        .send(
          'The client is not built yet.\n\nFor development run `npm run dev:web` (Vite on :5173) and `npm run dev` (API on :3000).\nFor production run `npm run build` first.\n',
        );
    });
  }

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err instanceof HttpError) {
      return res.status(err.status).json({
        error: { code: err.code, message: err.message, ...(err.field ? { field: err.field } : {}) },
      });
    }
    if (err?.type === 'entity.parse.failed') {
      return res
        .status(400)
        .json({ error: { code: 'invalid_json', message: 'The request body must be valid JSON.' } });
    }
    if (err?.type === 'entity.too.large') {
      return res
        .status(413)
        .json({ error: { code: 'too_large', message: 'That request body is too large.' } });
    }

    console.error('[error]', err);
    return res.status(500).json({
      error: { code: 'server_error', message: 'Something went wrong on our side. Please try again.' },
    });
  });

  return { app, store };
}
