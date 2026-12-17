import { randomBytes } from 'node:crypto';
import { Accounts } from './accounts/accounts';
import { openStore } from './accounts/open-store';
import { startServer } from './server';
import { testHooksFromEnv } from './test-hooks';

const port = Number(process.env.PORT ?? 8080);
// TEST_SEED / TEST_DECK are read only when NODE_ENV=test (test-plan §3.5).
const testHooks = testHooksFromEnv(process.env);

const { store, kind } = await openStore(process.env);
// Without AUTH_SECRET every restart signs everyone out; fine for development only.
const secret = process.env.AUTH_SECRET ?? randomBytes(32).toString('base64url');
const accounts = new Accounts(store, { secret });

// Turns on the study export (P-7.4); without it /admin/study.csv does not exist.
const adminToken = process.env.ADMIN_TOKEN || undefined;
const server = await startServer({
  port,
  accounts,
  ...(adminToken ? { adminToken } : {}),
  ...(testHooks ? { testHooks } : {}),
});
console.log(`[server] Qubit Arena listening on ws://localhost:${server.port}`);
console.log(`[server] accounts: ${kind}`);
if (!process.env.AUTH_SECRET) console.log('[server] AUTH_SECRET not set: sign-ins end on restart');
console.log(
  `[server] study export: ${adminToken ? 'on (/admin/study.csv)' : 'off (no ADMIN_TOKEN)'}`,
);
if (testHooks) console.log('[server] TEST MODE: fixed seed/deck', JSON.stringify(testHooks));
