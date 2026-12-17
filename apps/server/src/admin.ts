import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { GameServer } from './game-server';
import { studyCsv } from './study/export';

const digest = (s: string) => createHash('sha256').update(s).digest();

/** Compares hashes so neither the length nor the content leaks through timing. */
function tokenMatches(given: string, expected: string): boolean {
  return timingSafeEqual(digest(given), digest(expected));
}

function reply(res: ServerResponse, status: number, body: string, headers = {}): void {
  res.writeHead(status, { 'cache-control': 'no-store', 'content-type': 'text/plain', ...headers });
  res.end(body);
}

/**
 * Plain HTTP beside the WebSocket (P-7.4). The only route is GET /admin/study.csv with
 * `Authorization: Bearer <ADMIN_TOKEN>`; with no ADMIN_TOKEN set it does not exist.
 */
export function adminHandler(game: GameServer, adminToken: string | undefined) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (!adminToken || path !== '/admin/study.csv') return reply(res, 404, 'Not found');
    if (req.method !== 'GET') return reply(res, 405, 'Use GET', { allow: 'GET' });
    const auth = req.headers.authorization ?? '';
    const given = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
    if (!given || !tokenMatches(given, adminToken)) {
      return reply(res, 401, 'Wrong or missing admin token', { 'www-authenticate': 'Bearer' });
    }
    game.studyRecords().then(
      (records) => {
        const day = new Date().toISOString().slice(0, 10);
        reply(res, 200, studyCsv(records), {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="study-${day}.csv"`,
          'x-study-count': String(records.length),
        });
      },
      (e: unknown) => {
        console.error('[admin] study export failed', e);
        reply(res, 500, 'Export failed');
      },
    );
  };
}
