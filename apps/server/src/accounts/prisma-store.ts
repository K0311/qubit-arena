import type { EndReason, Mode, PlayerId, Side, Winner } from '@qa/engine';
import type { PrismaClient } from '../generated/prisma/client';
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

type UserRow = { id: number; displayName: string; passwordHash: string };
const toUser = (u: UserRow): UserRecord => ({
  id: u.id,
  name: u.displayName,
  passwordHash: u.passwordHash,
});

const toStats = (r: { rating: number; gamesPlayed: number; wins: number; draws: number }) => ({
  rating: r.rating,
  games: r.gamesPlayed,
  wins: r.wins,
  draws: r.draws,
});

/** Unique-constraint violation (Prisma error code). */
const isUniqueViolation = (e: unknown) =>
  typeof e === 'object' && e !== null && 'code' in e && e.code === 'P2002';

/**
 * Accounts in PostgreSQL through Prisma (architecture.md §8). The columns hold the protocol's
 * string unions (mode, seat, side, winner, end reason); only this class writes them.
 */
export class PrismaStore implements AccountStore {
  constructor(
    private readonly db: PrismaClient,
    private readonly onClose: () => Promise<void> = () => db.$disconnect(),
  ) {}

  async createUser(name: string, passwordHash: string): Promise<UserRecord | 'NAME_TAKEN'> {
    try {
      const u = await this.db.user.create({
        data: { displayName: name.trim(), nameKey: nameKey(name), passwordHash },
      });
      return toUser(u);
    } catch (e) {
      if (isUniqueViolation(e)) return 'NAME_TAKEN';
      throw e;
    }
  }

  async findUserByName(name: string): Promise<UserRecord | null> {
    const u = await this.db.user.findUnique({ where: { nameKey: nameKey(name) } });
    return u ? toUser(u) : null;
  }

  async getUser(id: number): Promise<UserRecord | null> {
    const u = await this.db.user.findUnique({ where: { id } });
    return u ? toUser(u) : null;
  }

  async stats(userId: number): Promise<Record<Mode, ModeStats>> {
    const rows = await this.db.rating.findMany({ where: { userId } });
    const of = (mode: Mode) => {
      const r = rows.find((x) => x.mode === mode);
      return r ? toStats(r) : { ...NEW_STATS };
    };
    return { SOLO: of('SOLO'), TEAM: of('TEAM') };
  }

  async saveMatch(match: FinishedMatch): Promise<SavedMatch> {
    const rated = isRated(match.seats);
    // One transaction, so a match and its rating changes are saved together or not at all.
    return this.db.$transaction(async (tx) => {
      const before = new Map<number, ModeStats>();
      let after = new Map<number, ModeStats>();
      if (rated) {
        const ids = match.seats.map((s) => s.userId!);
        const rows = await tx.rating.findMany({
          where: { mode: match.mode, userId: { in: ids } },
        });
        for (const id of ids) {
          const r = rows.find((x) => x.userId === id);
          before.set(id, r ? toStats(r) : { ...NEW_STATS });
        }
        after = ratedStats(match, before);
        for (const [userId, s] of after) {
          const data = { rating: s.rating, gamesPlayed: s.games, wins: s.wins, draws: s.draws };
          await tx.rating.upsert({
            where: { userId_mode: { userId, mode: match.mode } },
            create: { userId, mode: match.mode, ...data },
            update: data,
          });
        }
      }
      const seats = match.seats.map((s) => ({
        ...s,
        ratingBefore: rated ? before.get(s.userId!)!.rating : null,
        ratingAfter: rated ? after.get(s.userId!)!.rating : null,
      }));
      const row = await tx.match.create({
        data: {
          mode: match.mode,
          startedAt: match.startedAt,
          endedAt: match.endedAt,
          endReason: match.endReason,
          blueScore: match.blueScore,
          redScore: match.redScore,
          winner: match.winner,
          rated,
          players: {
            create: seats.map((s) => ({
              seat: s.seat,
              side: s.side,
              name: s.name,
              userId: s.userId,
              ratingBefore: s.ratingBefore,
              ratingAfter: s.ratingAfter,
            })),
          },
        },
      });
      return { matchId: row.id, rated, seats };
    });
  }

  async leaderboard(mode: Mode, limit: number): Promise<LeaderboardRow[]> {
    const rows = await this.db.rating.findMany({
      where: { mode, gamesPlayed: { gt: 0 } },
      include: { user: { select: { displayName: true } } },
      orderBy: [{ rating: 'desc' }, { gamesPlayed: 'desc' }],
      take: limit,
    });
    // The database orders by rating; byStanding settles equal rows by name, as MemoryStore does.
    return rows
      .map((r) => ({ name: r.user.displayName, ...toStats(r) }))
      .sort(byStanding)
      .map((r, i) => ({ rank: i + 1, ...r }));
  }

  async history(userId: number, limit: number): Promise<HistoryEntry[]> {
    const mine = await this.db.matchPlayer.findMany({
      where: { userId },
      include: { match: { include: { players: { orderBy: { seat: 'asc' } } } } },
      orderBy: [{ match: { endedAt: 'desc' } }, { matchId: 'desc' }],
      take: limit,
    });
    return mine.map(({ match: m, ...p }) => ({
      matchId: m.id,
      mode: m.mode as Mode,
      endedAt: m.endedAt,
      seat: p.seat as PlayerId,
      side: p.side as Side,
      winner: m.winner as Winner,
      endReason: m.endReason as EndReason,
      blueScore: m.blueScore,
      redScore: m.redScore,
      rated: m.rated,
      ratingBefore: p.ratingBefore,
      ratingAfter: p.ratingAfter,
      players: m.players.map((x) => ({
        seat: x.seat as PlayerId,
        side: x.side as Side,
        name: x.name,
      })),
    }));
  }

  close(): Promise<void> {
    return this.onClose();
  }

  // The study record is one JSON document (architecture.md §8): it is written by this server
  // only and read whole, so columns per answer would add nothing but migrations.
  async getStudy(code: string): Promise<StudyRecord | null> {
    const row = await this.db.studyParticipant.findUnique({ where: { code } });
    return row ? (row.record as unknown as StudyRecord) : null;
  }

  async saveStudy(record: StudyRecord): Promise<void> {
    const data = { record: record as unknown as object };
    await this.db.studyParticipant.upsert({
      where: { code: record.code },
      create: { code: record.code, ...data },
      update: data,
    });
  }

  async listStudies(): Promise<StudyRecord[]> {
    const rows = await this.db.studyParticipant.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((r) => r.record as unknown as StudyRecord);
  }
}
