import { createInterface } from 'node:readline/promises';
import { loadEnv } from '../env';
import { createLogger } from '../logger';
import { dropAppTables, migrate } from './migrate';
import { createPool } from './pool';
import { seedTemplates } from '../templates/seed';

/**
 * Usage:
 *   pnpm db:migrate          apply pending migrations
 *   pnpm db:reset            DESTRUCTIVE: drop CollabSpace tables, then migrate (local databases only)
 */
async function main(): Promise<void> {
  const command = process.argv[2];
  const env = loadEnv();
  const logger = createLogger(env);
  const url = new URL(env.DATABASE_URL);
  const db = createPool(env.DATABASE_URL, logger, { max: 2 });

  try {
    if (command === 'migrate') {
      const result = await migrate(db);
      console.log(
        result.applied.length
          ? `Applied migrations: ${result.applied.join(', ')}`
          : 'Database is up to date.',
      );
    } else if (command === 'seed-templates') {
      const r = await seedTemplates(db);
      console.log(
        `Templates: ${r.total} in catalogue (${r.inserted} added, ${r.updated} updated, ${r.unchanged} unchanged).`,
      );
    } else if (command === 'reset') {
      const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname);
      if (!local || env.NODE_ENV === 'production') {
        throw new Error(
          `Refusing to reset "${url.hostname}": reset only runs against a local database outside production.`,
        );
      }
      const dbName = url.pathname.slice(1);
      console.warn(
        `\n  WARNING: this permanently deletes ALL boards in database "${dbName}" on ${url.hostname}.\n`,
      );
      if (!process.argv.includes('--yes')) {
        const rl = createInterface({ input: process.stdin, output: process.stdout });
        const answer = await rl.question(`Type the database name (${dbName}) to continue: `);
        rl.close();
        if (answer.trim() !== dbName) throw new Error('Reset cancelled.');
      }
      await dropAppTables(db);
      const result = await migrate(db);
      console.log(`Reset complete. Applied migrations: ${result.applied.join(', ')}`);
    } else {
      throw new Error('Usage: db <migrate|reset>');
    }
  } finally {
    await db.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
