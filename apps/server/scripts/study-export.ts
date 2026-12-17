/**
 * Downloads the user-study results as CSV from a running server (P-7.4). Usage:
 *   ADMIN_TOKEN=… pnpm study:export [out.csv] [--server http://localhost:8080]
 * The server must run with the same ADMIN_TOKEN. Asking the server, not the database, also
 * works with the in-memory store and includes steps whose save is still in flight.
 */
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const args = process.argv.slice(2).filter((a) => a !== '--');
const flag = args.indexOf('--server');
const server = (flag >= 0 ? args[flag + 1] : process.env.STUDY_SERVER) ?? 'http://localhost:8080';
const out =
  args.find((a, i) => !a.startsWith('--') && (flag < 0 || i !== flag + 1)) ??
  `study-${new Date().toISOString().slice(0, 10)}.csv`;
const token = process.env.ADMIN_TOKEN;

if (!token) {
  console.error('Set ADMIN_TOKEN to the token the server was started with.');
  process.exit(1);
}

const url = new URL('/admin/study.csv', server.replace(/^ws/, 'http'));
const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } }).catch(
  (e: unknown) => {
    console.error(`Cannot reach ${url.origin}: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  },
);
if (!res.ok) {
  const why =
    res.status === 404
      ? 'the server has no ADMIN_TOKEN set, so the export is off'
      : res.status === 401
        ? 'the server has a different ADMIN_TOKEN'
        : await res.text();
  console.error(`Export failed (${res.status}): ${why}`);
  process.exit(1);
}

const csv = await res.text();
// pnpm runs this inside apps/server; a relative path means where the command was typed.
const path = resolve(process.env.INIT_CWD ?? process.cwd(), out);
await writeFile(path, csv, 'utf8');
const rows = Number(res.headers.get('x-study-count') ?? 0);
console.log(`Saved ${rows} participant${rows === 1 ? '' : 's'} to ${path}`);
