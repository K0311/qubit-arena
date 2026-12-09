import { MemoryStore } from './memory-store';
import type { AccountStore } from './store';

/**
 * PostgreSQL when DATABASE_URL is set (run `pnpm --filter @qa/server db:migrate` first);
 * otherwise accounts live in memory and are lost when the server stops. Prisma and pg are
 * imported only when needed, so a development server without a database starts quickly.
 */
export async function openStore(
  env: NodeJS.ProcessEnv,
): Promise<{ store: AccountStore; kind: string }> {
  const url = env.DATABASE_URL;
  if (!url) return { store: new MemoryStore(), kind: 'in memory (set DATABASE_URL to keep them)' };
  const [{ PrismaPg }, { PrismaClient }, { PrismaStore }] = await Promise.all([
    import('@prisma/adapter-pg'),
    import('../generated/prisma/client'),
    import('./prisma-store'),
  ]);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  return { store: new PrismaStore(prisma), kind: 'PostgreSQL' };
}
