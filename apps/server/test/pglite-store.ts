import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { PrismaStore } from '../src/accounts/prisma-store';
import { PrismaClient } from '../src/generated/prisma/client';

const MIGRATIONS = join(import.meta.dirname, '..', 'prisma', 'migrations');

/**
 * A PrismaStore on PGlite (PostgreSQL compiled to WebAssembly, in this process), with the real
 * migrations applied. Tests the same SQL that production runs, with no database server.
 */
export async function pgliteStore(): Promise<PrismaStore> {
  const db = new PGlite();
  for (const dir of readdirSync(MIGRATIONS, { withFileTypes: true })) {
    if (dir.isDirectory())
      await db.exec(readFileSync(join(MIGRATIONS, dir.name, 'migration.sql'), 'utf8'));
  }
  const prisma = new PrismaClient({ adapter: new PrismaPGlite(db) });
  return new PrismaStore(prisma, async () => {
    await prisma.$disconnect();
    await db.close();
  });
}
