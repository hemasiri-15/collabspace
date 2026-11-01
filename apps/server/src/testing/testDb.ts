import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { BoardDoc } from '@collabspace/collaboration';
import type { NewBoardObject } from '@collabspace/shared';
import { migrate } from '../db/migrate';
import { createPool, type Db } from '../db/pool';
import { createLogger } from '../logger';

/**
 * Tests never touch the development database. Each call creates a brand-new database named
 * collabspace_test_<random> through an admin connection and drops it afterwards.
 *
 * TEST_DATABASE_URL points at any database on a server where the role may CREATE DATABASE.
 */
const ADMIN_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://collabspace:collabspace@localhost:5432/postgres';
const PREFIX = 'collabspace_test_';

export interface TestDatabase {
  db: Db;
  url: string;
  name: string;
  drop(): Promise<void>;
}

export async function createTestDatabase(
  options: { migrate?: boolean } = {},
): Promise<TestDatabase> {
  const name = `${PREFIX}${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
  } catch (err) {
    throw new Error(
      `Cannot create a test database. Start PostgreSQL and make sure the role can CREATE DATABASE ` +
        `(see README "Database"). Tried ${redact(ADMIN_URL)}: ${(err as Error).message}`,
      { cause: err },
    );
  } finally {
    await admin.end().catch(() => undefined);
  }
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const db = createPool(url.toString(), createLogger({ LOG_LEVEL: 'silent', NODE_ENV: 'test' }), {
    max: 4,
  });
  if (options.migrate !== false) await migrate(db);
  return {
    db,
    url: url.toString(),
    name,
    async drop() {
      await db.end().catch(() => undefined);
      const a = new pg.Client({ connectionString: ADMIN_URL });
      await a.connect();
      try {
        // Safety: this helper can only ever drop databases it created.
        if (name.startsWith(PREFIX)) await a.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await a.end();
      }
    },
  };
}

function redact(url: string): string {
  const u = new URL(url);
  u.password = '***';
  return u.toString();
}

/** One object of every supported type, to prove nothing is lost in storage. */
export const ALL_OBJECTS: NewBoardObject[] = [
  {
    type: 'rectangle',
    x: 10,
    y: 20,
    width: 100,
    height: 50,
    fill: '#fff',
    stroke: 'auto',
    strokeWidth: 3,
    radius: 8,
  },
  {
    type: 'ellipse',
    x: -40,
    y: 5,
    width: 80,
    height: 80,
    fill: 'transparent',
    stroke: '#f00',
    strokeWidth: 2,
  },
  { type: 'line', x: 0, y: 0, dx: 120, dy: -30, stroke: 'auto', strokeWidth: 4 },
  { type: 'arrow', x: 5, y: 5, dx: 60, dy: 60, stroke: '#0af', strokeWidth: 2 },
  {
    type: 'freehand',
    x: 100,
    y: 100,
    points: [0, 0, 5, 7, 12, 9, 30, 40],
    stroke: 'auto',
    strokeWidth: 3,
  },
  {
    type: 'text',
    x: 200,
    y: 30,
    width: 90,
    height: 30,
    text: 'Héllo <b>& wörld</b> 🎨',
    fontSize: 24,
    color: 'auto',
  },
  {
    type: 'sticky',
    x: 300,
    y: 300,
    width: 170,
    height: 130,
    text: 'Ship it',
    fontSize: 17,
    color: '#fde68a',
  },
];

export function buildDoc(objects: NewBoardObject[] = ALL_OBJECTS): BoardDoc {
  const doc = new BoardDoc();
  for (const o of objects) doc.add(o);
  return doc;
}

export function toBase64(doc: BoardDoc): string {
  return Buffer.from(doc.encodeState()).toString('base64');
}
