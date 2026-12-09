import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/accounts/memory-store';
import type { AccountStore, FinishedMatch, MatchSeat } from '../src/accounts/store';
import { pgliteStore } from './pglite-store';

const at = (min: number) => new Date(Date.UTC(2027, 1, 1, 10, min));

function match(seats: MatchSeat[], winner: FinishedMatch['winner'], min = 10): FinishedMatch {
  return {
    mode: seats.length === 2 ? 'SOLO' : 'TEAM',
    startedAt: at(min - 10),
    endedAt: at(min),
    endReason: winner === 'DRAW' ? 'DRAW' : 'TARGET',
    blueScore: winner === 'BLUE' ? 7 : 3,
    redScore: winner === 'RED' ? 7 : 3,
    winner,
    seats,
  };
}

// Solo: P1 Blue, P2 Red. Team: P1+P2 Blue, P3+P4 Red (rules.md §5).
const solo = (blue: number | null, red: number | null): MatchSeat[] => [
  { seat: 'P1', side: 'BLUE', name: `u${blue}`, userId: blue },
  { seat: 'P2', side: 'RED', name: `u${red}`, userId: red },
];
const team = (ids: (number | null)[]): MatchSeat[] =>
  (['P1', 'P2', 'P3', 'P4'] as const).map((s, i) => ({
    seat: s,
    side: i < 2 ? 'BLUE' : 'RED',
    name: `u${ids[i]}`,
    userId: ids[i] ?? null,
  }));

for (const [label, make] of [
  ['MemoryStore', async () => new MemoryStore()],
  ['PrismaStore on PGlite', pgliteStore],
] as const) {
  describe(`${label}: accounts, match history and ratings (architecture.md §8)`, () => {
    let store: AccountStore;
    beforeEach(async () => {
      store = await make();
    });
    afterEach(async () => {
      await store.close();
    });

    async function user(name: string) {
      const u = await store.createUser(name, `hash-${name}`);
      if (u === 'NAME_TAKEN') throw new Error('taken');
      return u;
    }

    it('creates an account and finds it by name in any letter case', async () => {
      const ann = await user('Ann');
      expect(ann).toMatchObject({ name: 'Ann', passwordHash: 'hash-Ann' });
      expect(await store.findUserByName('aNN')).toEqual(ann);
      expect(await store.getUser(ann.id)).toEqual(ann);
      expect(await store.findUserByName('Bob')).toBeNull();
      expect(await store.getUser(9999)).toBeNull();
    });

    it('a name that differs only in letter case is taken', async () => {
      await user('Ann');
      expect(await store.createUser('ANN', 'x')).toBe('NAME_TAKEN');
    });

    it('a new account has 1000 and no games in both modes', async () => {
      const ann = await user('Ann');
      expect(await store.stats(ann.id)).toEqual({
        SOLO: { rating: 1000, games: 0, wins: 0, draws: 0 },
        TEAM: { rating: 1000, games: 0, wins: 0, draws: 0 },
      });
    });

    it('a Solo match between two accounts is rated: +16 / -16 between equals', async () => {
      const ann = await user('Ann');
      const bob = await user('Bob');
      const saved = await store.saveMatch(match(solo(ann.id, bob.id), 'BLUE'));
      expect(saved.rated).toBe(true);
      expect(saved.seats).toEqual([
        expect.objectContaining({
          seat: 'P1',
          userId: ann.id,
          ratingBefore: 1000,
          ratingAfter: 1016,
        }),
        expect.objectContaining({
          seat: 'P2',
          userId: bob.id,
          ratingBefore: 1000,
          ratingAfter: 984,
        }),
      ]);
      expect((await store.stats(ann.id)).SOLO).toEqual({
        rating: 1016,
        games: 1,
        wins: 1,
        draws: 0,
      });
      expect((await store.stats(bob.id)).SOLO).toEqual({
        rating: 984,
        games: 1,
        wins: 0,
        draws: 0,
      });
      expect((await store.stats(ann.id)).TEAM.games).toBe(0);
    });

    it('a match with a guest or a bot is saved but not rated', async () => {
      const ann = await user('Ann');
      const saved = await store.saveMatch(match(solo(ann.id, null), 'BLUE'));
      expect(saved.rated).toBe(false);
      expect(saved.seats[0]).toMatchObject({ ratingBefore: null, ratingAfter: null });
      expect((await store.stats(ann.id)).SOLO.games).toBe(0);
      const [h] = await store.history(ann.id, 10);
      expect(h).toMatchObject({ matchId: saved.matchId, rated: false, seat: 'P1', side: 'BLUE' });
    });

    it('one account in two seats is not rated', async () => {
      const ann = await user('Ann');
      expect((await store.saveMatch(match(solo(ann.id, ann.id), 'BLUE'))).rated).toBe(false);
      expect((await store.stats(ann.id)).SOLO.games).toBe(0);
    });

    it('Team: both teammates get the same change; a draw counts as a draw', async () => {
      const [a, b, c, d] = [await user('A'), await user('B'), await user('C'), await user('D')];
      await store.saveMatch(match(team([a.id, b.id, c.id, d.id]), 'RED'));
      expect((await store.stats(a.id)).TEAM.rating).toBe(984);
      expect((await store.stats(b.id)).TEAM.rating).toBe(984);
      expect((await store.stats(c.id)).TEAM).toEqual({ rating: 1016, games: 1, wins: 1, draws: 0 });
      await store.saveMatch(match(team([a.id, b.id, c.id, d.id]), 'DRAW', 20));
      const s = await store.stats(c.id);
      expect(s.TEAM.games).toBe(2);
      expect(s.TEAM.draws).toBe(1);
      expect(s.TEAM.rating).toBeLessThan(1016);
    });

    it('leaderboard: per mode, best first, only accounts with a rated game, ranked 1..n', async () => {
      const ann = await user('Ann');
      const bob = await user('Bob');
      const cat = await user('Cat');
      await user('Idle');
      await store.saveMatch(match(solo(ann.id, bob.id), 'BLUE', 10));
      await store.saveMatch(match(solo(cat.id, bob.id), 'BLUE', 20));
      const rows = await store.leaderboard('SOLO', 10);
      expect(rows.map((r) => [r.rank, r.name])).toEqual([
        [1, 'Ann'],
        [2, 'Cat'],
        [3, 'Bob'],
      ]);
      expect(rows[2]).toMatchObject({ games: 2, wins: 0, draws: 0 });
      expect(await store.leaderboard('TEAM', 10)).toEqual([]);
      expect(await store.leaderboard('SOLO', 1)).toHaveLength(1);
    });

    it('history: newest first, with every player of the match and the limit applied', async () => {
      const ann = await user('Ann');
      const bob = await user('Bob');
      await store.saveMatch(match(solo(ann.id, bob.id), 'BLUE', 10));
      await store.saveMatch(match(solo(bob.id, ann.id), 'BLUE', 30));
      const h = await store.history(ann.id, 10);
      expect(h.map((x) => x.side)).toEqual(['RED', 'BLUE']);
      expect(h[0]).toMatchObject({
        mode: 'SOLO',
        winner: 'BLUE',
        endReason: 'TARGET',
        blueScore: 7,
        redScore: 3,
        rated: true,
        ratingBefore: 1016,
        players: [
          { seat: 'P1', side: 'BLUE', name: `u${bob.id}` },
          { seat: 'P2', side: 'RED', name: `u${ann.id}` },
        ],
      });
      expect(h[0]!.endedAt.getTime()).toBe(at(30).getTime());
      expect(await store.history(ann.id, 1)).toHaveLength(1);
    });
  });
}
