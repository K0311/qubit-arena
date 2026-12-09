import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { MemoryStore } from './memory-store';
import { PrismaStore } from './prisma-store';
import type { AccountStore } from './store';

/**
 * PostgreSQL when DATABASE_URL is set (run `pnpm --filter @qa/server db:migrate` first);
 * otherwise accounts live in memory and are lost when the server stops.
 */
export function openStore(env: NodeJS.ProcessEnv): { store: AccountStore; kind: string } {
  const url = env.DATABASE_URL;
  if (!url) return { store: new MemoryStore(), kind: 'in memory (set DATABASE_URL to keep them)' };
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  return { store: new PrismaStore(prisma), kind: 'PostgreSQL' };
}
