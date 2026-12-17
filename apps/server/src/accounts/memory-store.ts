import type { Mode } from '@qa/engine';
import type { StudyRecord } from '../study/study';
import {
  byStanding,
  isRated,
  NEW_STATS,
  nameKey,
  ratedStats,
  type AccountStore,
  type FinishedMatch,
  type HistoryEntry,
  type LeaderboardRow,
  type ModeStats,
  type SavedMatch,
  type UserRecord,
} from './store';

type Stored = { id: number; match: FinishedMatch; saved: SavedMatch };

/** Accounts in memory: unit tests, and a server started without a database. */
export class MemoryStore implements AccountStore {
  private readonly users = new Map<number, UserRecord>();
  private readonly byName = new Map<string, number>();
  private readonly ratings = new Map<string, ModeStats>();
  private readonly matches: Stored[] = [];

  async createUser(name: string, passwordHash: string): Promise<UserRecord | 'NAME_TAKEN'> {
    const key = nameKey(name);
    if (this.byName.has(key)) return 'NAME_TAKEN';
    const user = { id: this.users.size + 1, name: name.trim(), passwordHash };
    this.users.set(user.id, user);
    this.byName.set(key, user.id);
    return user;
  }

  async findUserByName(name: string): Promise<UserRecord | null> {
    const id = this.byName.get(nameKey(name));
    return id === undefined ? null : (this.users.get(id) ?? null);
  }

  async getUser(id: number): Promise<UserRecord | null> {
    return this.users.get(id) ?? null;
  }

  async stats(userId: number): Promise<Record<Mode, ModeStats>> {
    return { SOLO: this.statsOf(userId, 'SOLO'), TEAM: this.statsOf(userId, 'TEAM') };
  }

  private statsOf(userId: number, mode: Mode): ModeStats {
    return { ...(this.ratings.get(`${userId}:${mode}`) ?? NEW_STATS) };
  }

  async saveMatch(match: FinishedMatch): Promise<SavedMatch> {
    const rated = isRated(match.seats);
    const before = new Map<number, ModeStats>();
    let after = new Map<number, ModeStats>();
    if (rated) {
      for (const s of match.seats) before.set(s.userId!, this.statsOf(s.userId!, match.mode));
      after = ratedStats(match, before);
      for (const [id, st] of after) this.ratings.set(`${id}:${match.mode}`, st);
    }
    const saved: SavedMatch = {
      matchId: this.matches.length + 1,
      rated,
      seats: match.seats.map((s) => ({
        ...s,
        ratingBefore: rated ? before.get(s.userId!)!.rating : null,
        ratingAfter: rated ? after.get(s.userId!)!.rating : null,
      })),
    };
    this.matches.push({ id: saved.matchId, match, saved });
    return saved;
  }

  async leaderboard(mode: Mode, limit: number): Promise<LeaderboardRow[]> {
    const rows = [...this.users.values()]
      .map((u) => ({ name: u.name, ...this.statsOf(u.id, mode) }))
      .filter((r) => r.games > 0)
      .sort(byStanding)
      .slice(0, limit);
    return rows.map((r, i) => ({ rank: i + 1, ...r }));
  }

  async history(userId: number, limit: number): Promise<HistoryEntry[]> {
    return this.matches
      .filter((m) => m.saved.seats.some((s) => s.userId === userId))
      .sort((a, b) => b.match.endedAt.getTime() - a.match.endedAt.getTime() || b.id - a.id)
      .slice(0, limit)
      .map(({ match: m, saved }) => {
        const mine = saved.seats.find((s) => s.userId === userId)!;
        return {
          matchId: saved.matchId,
          mode: m.mode,
          endedAt: m.endedAt,
          seat: mine.seat,
          side: mine.side,
          winner: m.winner,
          endReason: m.endReason,
          blueScore: m.blueScore,
          redScore: m.redScore,
          rated: saved.rated,
          ratingBefore: mine.ratingBefore,
          ratingAfter: mine.ratingAfter,
          players: m.seats.map((s) => ({ seat: s.seat, side: s.side, name: s.name })),
        };
      });
  }

  private readonly studies = new Map<string, StudyRecord>();

  async getStudy(code: string): Promise<StudyRecord | null> {
    const r = this.studies.get(code);
    // A copy, as a database would give: callers never share an object with the store.
    return r ? structuredClone(r) : null;
  }

  async saveStudy(record: StudyRecord): Promise<void> {
    this.studies.set(record.code, structuredClone(record));
  }

  async listStudies(): Promise<StudyRecord[]> {
    return [...this.studies.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((r) => structuredClone(r));
  }

  async close(): Promise<void> {}
}
