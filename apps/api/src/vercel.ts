/**
 * The API as one Vercel function (api/index.mjs hands every /api request to it). Unlike index.ts
 * it doesn't listen, migrate the database (that is `db:migrate`, run on release) or start the
 * report scheduler and live connections, which need a server that keeps running.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildServer } from './server.js';
import { platformSettings } from './platform/platform-settings.js';

const REQUIRED = ['DATABASE_URL', 'COOKIE_SECRET', 'SETTINGS_ENCRYPTION_KEY'];
const SETTINGS_MAX_AGE_MS = 60_000;

type App = Awaited<ReturnType<typeof buildServer>>;
let starting: Promise<App> | null = null;

export function missingSettings(env: NodeJS.ProcessEnv = process.env): string[] {
  return REQUIRED.filter((name) => !env[name]?.trim());
}

async function start(): Promise<App> {
  const missing = missingSettings();
  if (missing.length) throw new Error(`Set these environment variables: ${missing.join(', ')}`);
  const app = await buildServer();
  await app.ready();
  return app;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let app: App;
  try {
    starting ??= start();
    app = await starting;
    await platformSettings.refreshIfOlderThan(SETTINGS_MAX_AGE_MS);
  } catch (err) {
    // The next request tries again (the database may have been waking up)
    starting = null;
    console.error('The API could not start:', err);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Retry-After', '5');
    res.end(JSON.stringify({ statusCode: 503, error: 'Service Unavailable', message: 'The server is not ready. Try again in a moment.' }));
    return;
  }
  // Resolves once the reply is sent, so the function isn't paused half-way through it
  await new Promise<void>((resolve) => {
    res.once('close', resolve);
    app.server.emit('request', req, res);
  });
}
