/**
 * Brings the database up to date without starting the server: `pnpm db:migrate`.
 * With --release-only (the Vercel build) it does so for production deployments only, so a
 * preview of a branch never changes the database.
 */
import { initializeMetadataCatalog } from '../db/catalog-init.js';
import { directPool, liveNotifyPool, pool } from '../db/pool.js';

async function main() {
  if (process.argv.includes('--release-only') && process.env.VERCEL_ENV !== 'production') {
    console.log('Not a production release: the database is left as it is.');
    return;
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  await initializeMetadataCatalog();
  console.log('The database is up to date.');
}

main()
  .catch((err) => {
    console.error('Could not update the database:', err);
    process.exitCode = 1;
  })
  .finally(() => Promise.all([pool.end(), directPool.end(), liveNotifyPool.end()]));
