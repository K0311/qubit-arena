import type { EndReason, Mode, PlayerId, Side, Winner } from '@qa/engine';
import type { StudyRecord } from '../study/study';
import { rateMatch, START_RATING } from './elo';

export type UserRecord = {
  readonly id: number;
  readonly name: string;
  readonly passwordHash: string;
};

export type ModeStats = { rating: number; games: number; wins: number; draws: number };
export const NEW_STATS: ModeStats = { rating: START_RATING, games: 0, wins: 0, draws: 0 };

/** One seat of a finished match. Guests and bots have no account (userId null). */
export type MatchSeat = {
  readonly seat: PlayerId;
  readonly side: Side;
  readonly name: string;
  readonly userId: number | null;
};

export type FinishedMatch = {
  readonly mode: Mode;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly endReason: EndReason;
  readonly blueScore: number;
  readonly redScore: number;
  readonly winner: Winner;
  readonly seats: readonly MatchSeat[];
};

export type SavedSeat = MatchSeat & { ratingBefore: number | null; ratingAfter: number | null };
export type SavedMatch = { matchId: number; rated: boolean; seats: SavedSeat[] };

export type LeaderboardRow = {
  rank: number;
  name: string;
  rating: number;
  games: number;
  wins: number;
  draws: number;
};

export type HistoryEntry = {
  matchId: number;
  mode: Mode;
  endedAt: Date;
  /** The account's own seat in this match. */
  seat: PlayerId;
  side: Side;
  winner: Winner;
  endReason: EndReason;
  blueScore: number;
  redScore: number;
  rated: boolean;
  ratingBefore: number | null;
  ratingAfter: number | null;
  players: { seat: PlayerId; side: Side; name: string }[];
};

/**
 * Where accounts, finished matches, ratings and user-study records live (architecture.md §8). MemoryStore serves
 * the unit tests; PrismaStore serves PostgreSQL in production and PGlite in its own tests. Both
 * pass the same contract tests (test/account-store.test.ts).
 */
export interface AccountStore {
  /** NAME_TAKEN when another account has the same name in any letter case. */
  createUser(name: string, passwordHash: string): Promise<UserRecord | 'NAME_TAKEN'>;
  findUserByName(name: string): Promise<UserRecord | null>;
  getUser(id: number): Promise<UserRecord | null>;
  /** Both modes, with the starting values for a mode not played yet. */
  stats(userId: number): Promise<Record<Mode, ModeStats>>;
  /** Saves the match and, when it is rated, every account's new rating, all at once. */
  saveMatch(match: FinishedMatch): Promise<SavedMatch>;
  /** Accounts with at least one rated game in the mode, best first. */
  leaderboard(mode: Mode, limit: number): Promise<LeaderboardRow[]>;
  /** The account's most recent matches, newest first. */
  history(userId: number, limit: number): Promise<HistoryEntry[]>;
  /** A user-study participant by code (P-7.3), or null for a new code. */
  getStudy(code: string): Promise<StudyRecord | null>;
  /** Creates or replaces the participant's record. */
  saveStudy(record: StudyRecord): Promise<void>;
  /** Every participant, oldest first (export, P-7.4). */
  listStudies(): Promise<StudyRecord[]>;
  close(): Promise<void>;
}

/** Case-insensitive key that keeps "Ann" and "ann" from being two accounts. */
export const nameKey = (name: string): string => name.trim().toLowerCase();

/**
 * Only a match where every seat was a different signed-in account counts for the leaderboard:
 * bots and guests cannot be farmed for points, and one person in two seats gains nothing.
 */
export function isRated(seats: readonly MatchSeat[]): boolean {
  const ids = seats.map((s) => s.userId);
  return ids.every((id) => id !== null) && new Set(ids).size === ids.length;
}

/** New stats for every account in a rated match, from the stats before it. */
export function ratedStats(
  match: FinishedMatch,
  before: ReadonlyMap<number, ModeStats>,
): Map<number, ModeStats> {
  const of = (s: MatchSeat) => before.get(s.userId!) ?? NEW_STATS;
  const side = (x: Side) => match.seats.filter((s) => s.side === x).map((s) => of(s).rating);
  const delta = rateMatch({ BLUE: side('BLUE'), RED: side('RED') }, match.winner);
  const after = new Map<number, ModeStats>();
  for (const s of match.seats) {
    const old = of(s);
    after.set(s.userId!, {
      rating: old.rating + delta[s.side],
      games: old.games + 1,
      wins: old.wins + (match.winner === s.side ? 1 : 0),
      draws: old.draws + (match.winner === 'DRAW' ? 1 : 0),
    });
  }
  return after;
}

/** Leaderboard order: rating, then more games, then name, so equal rows never swap. */
export function byStanding(
  a: { name: string; rating: number; games: number },
  b: { name: string; rating: number; games: number },
): number {
  return b.rating - a.rating || b.games - a.games || a.name.localeCompare(b.name);
}
