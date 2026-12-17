import { z } from 'zod';
import type { GameEvent, GameView } from '@qa/engine';
import {
  ballPositionSchema,
  botLevelSchema,
  cardKindSchema,
  chatTextSchema,
  emoteSchema,
  count,
  endReasonSchema,
  kickoffPositionSchema,
  modeSchema,
  phaseSchema,
  playerNameSchema,
  roomCodeSchema,
  roomNameSchema,
  seatSchema,
  sideRecord,
  sideSchema,
  stateVersionSchema,
  studyCodeSchema,
  studyStageSchema,
  visibilitySchema,
  winnerSchema,
} from './shared';

export const PROTOCOL_VERSION = 1;

const cardSchema = z.strictObject({ id: z.number().int().positive(), kind: cardKindSchema });
const complexSchema = z.strictObject({ re: z.number(), im: z.number() });

export const gameConfigSchema = z.strictObject({
  mode: modeSchema,
  targetScore: z.number().int().positive(),
  timeLimitMs: count,
  turnTimerMs: count,
  handSize: z.number().int().positive(),
  deckCounts: z.record(cardKindSchema, count),
  suddenDeath: z.boolean(),
  challengeQuestions: z.number().int().positive(),
});

export const gameEventSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('OPENING_ROLL'),
    blue: z.number().int().min(1).max(6),
    red: z.number().int().min(1).max(6),
  }),
  z.strictObject({
    type: z.literal('KICKOFF'),
    side: sideSchema.optional(),
    ball: kickoffPositionSchema,
  }),
  z.strictObject({
    type: z.literal('CARD_PLAYED'),
    player: seatSchema,
    card: cardSchema,
    from: ballPositionSchema,
    to: ballPositionSchema,
    byTimeout: z.boolean(),
  }),
  z.strictObject({ type: z.literal('MEASURED'), outcome: kickoffPositionSchema }),
  z.strictObject({ type: z.literal('TOUCHDOWN'), side: sideSchema, player: seatSchema }),
  z.strictObject({ type: z.literal('TIME_UP') }),
  z.strictObject({ type: z.literal('CHALLENGE_STARTED'), questions: z.number().int().positive() }),
  z.strictObject({
    type: z.literal('CHALLENGE_ANSWERED'),
    side: sideSchema,
    player: seatSchema,
  }),
  z.strictObject({
    type: z.literal('CHALLENGE_RESULT'),
    questionId: z.string().min(1),
    correctChoice: count,
    correct: sideRecord(z.boolean()),
    explanation: z.string().min(1).max(300),
  }),
  z.strictObject({ type: z.literal('GAME_OVER'), reason: endReasonSchema, winner: winnerSchema }),
]) satisfies z.ZodType<GameEvent>;

/**
 * What one connection may see (rules.md §9), mirroring the engine's viewFor(). Strict, so a
 * server bug that adds the deck, the seed or a quiz answer fails validation (T-S-03).
 */
export const gameViewSchema = z
  .strictObject({
    viewer: z.union([seatSchema, z.literal('SPECTATOR')]),
    config: gameConfigSchema,
    phase: phaseSchema,
    turn: seatSchema,
    score: sideRecord(count),
    // Solo |p f⟩ = 4 amplitudes; Team |b r f⟩ = 8 (rules.md §4.1). Checked against the mode below.
    qubits: z.array(complexSchema).min(4).max(8),
    ball: ballPositionSchema,
    partner: ballPositionSchema,
    partners: sideRecord(ballPositionSchema).optional(),
    fogOwner: z.enum(['BLUE', 'RED', 'BOTH']).optional(),
    hands: z.partialRecord(seatSchema, z.array(cardSchema)),
    handCounts: z.partialRecord(seatSchema, count),
    deckCount: count,
    discard: z.array(cardSchema),
    timeUp: z.boolean(),
    log: z.array(gameEventSchema),
    version: count,
    endReason: endReasonSchema.optional(),
    winner: winnerSchema.optional(),
    challenge: z
      .strictObject({
        index: count,
        scores: sideRecord(count),
        answered: sideRecord(z.boolean()),
        sideChoice: z.number().int().min(0).max(5).optional(),
        question: z.strictObject({
          id: z.string().min(1),
          prompt: z.string().min(1),
          choices: z.array(z.string()).min(2).max(6),
        }),
      })
      .optional(),
  })
  .superRefine((v, ctx) => {
    const team = v.config.mode === 'TEAM';
    if (v.qubits.length !== (team ? 8 : 4)) {
      ctx.addIssue({
        code: 'custom',
        message: `${v.config.mode} needs ${team ? 8 : 4} amplitudes`,
      });
    }
    if (team !== (v.partners !== undefined)) {
      ctx.addIssue({ code: 'custom', message: 'partners are sent in Team mode only' });
    }
    if (!team && v.fogOwner !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'fogOwner is Team only' });
    }
  }) satisfies z.ZodType<GameView>;

/**
 * Clock readings at the moment the server sent a GAME_VIEW (ui-spec §7.1 clocks, §7.5 log).
 * Remaining times rather than wall-clock deadlines, so the client never depends on its own
 * clock matching the server's; it counts down locally from these values.
 */
export const clocksSchema = z.strictObject({
  /** Match time left. */
  gameMs: count,
  /** Turn time left; null when no turn timer runs (Challenge, finished game). */
  turnMs: count.nullable(),
  /** Match time left when each entry of view.log happened (same length as view.log). */
  logGameMs: z.array(count),
});

const seatInfoSchema = z.strictObject({
  name: playerNameSchema,
  ready: z.boolean(),
  connected: z.boolean(),
  bot: z.boolean(),
  host: z.boolean(),
});

/** Lobby / room before the game (ui-spec §6). Seats not used by the mode are absent. */
export const roomSchema = z.strictObject({
  code: roomCodeSchema,
  name: roomNameSchema,
  mode: modeSchema,
  visibility: visibilitySchema,
  status: z.enum(['WAITING', 'PLAYING', 'FINISHED']),
  settings: gameConfigSchema,
  seats: z.partialRecord(seatSchema, seatInfoSchema.nullable()),
  spectators: count,
  /** Bot strength in this room (P-6.4); host may change it before the game. */
  botLevel: botLevelSchema,
  /** Set only in a tutorial room: the lesson being played (rules.md §11). */
  tutorial: z.number().int().min(1).max(5).optional(),
});

/** One row of the lobby list (ui-spec §5): counts only, never who sits where. */
export const roomSummarySchema = z.strictObject({
  code: roomCodeSchema,
  name: roomNameSchema,
  mode: modeSchema,
  status: z.enum(['WAITING', 'PLAYING', 'FINISHED']),
  players: count,
  seats: z.union([z.literal(2), z.literal(4)]),
  spectators: count,
  settings: gameConfigSchema,
});

const ENGINE_ERROR_CODES = [
  'UNKNOWN_ACTION',
  'WRONG_PHASE',
  'NOT_YOUR_TURN',
  'NOT_SEATED',
  'CARD_NOT_IN_HAND',
  'EMPTY_HAND',
  'WRONG_QUESTION',
  'ALREADY_ANSWERED',
  'BAD_CHOICE',
] as const;
const PROTOCOL_ERROR_CODES = [
  'BAD_MESSAGE',
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'SEAT_TAKEN',
  'NOT_HOST',
  'NOT_IN_ROOM',
  'NOT_ALL_READY',
  'GAME_IN_PROGRESS',
  'RATE_LIMITED',
  // Accounts (P-6.1).
  'NAME_TAKEN',
  'BAD_LOGIN',
  'NOT_SIGNED_IN',
  /** The account database failed; the game itself is not affected. */
  'SERVER_ERROR',
] as const;
export const errorCodeSchema = z.enum([...ENGINE_ERROR_CODES, ...PROTOCOL_ERROR_CODES]);
export const engineErrorCodeSchema = z.enum(ENGINE_ERROR_CODES);

/** One mode's standing for an account (P-6.1). */
const modeStatsSchema = z.strictObject({
  rating: z.number().int(),
  games: count,
  wins: count,
  draws: count,
});

export const leaderboardRowSchema = modeStatsSchema.extend({
  rank: z.number().int().positive(),
  name: z.string().min(1).max(24),
});

export const historyEntrySchema = z.strictObject({
  matchId: z.number().int().positive(),
  mode: modeSchema,
  /** Wall-clock milliseconds (the server's clock; for display only). */
  endedAt: count,
  seat: seatSchema,
  side: sideSchema,
  winner: winnerSchema,
  endReason: endReasonSchema,
  blueScore: count,
  redScore: count,
  rated: z.boolean(),
  ratingBefore: z.number().int().nullable(),
  ratingAfter: z.number().int().nullable(),
  players: z.array(
    z.strictObject({ seat: seatSchema, side: sideSchema, name: z.string().min(1).max(24) }),
  ),
});

const studyQuestionSchema = z.strictObject({
  id: z.string().min(1).max(16),
  prompt: z.string().min(1).max(300),
  choices: z.array(z.string().min(1).max(120)).min(2).max(6),
});

const studyResultSchema = z.strictObject({
  pre: count,
  post: count,
  total: z.number().int().positive(),
  review: z.array(
    z.strictObject({
      id: z.string().min(1).max(16),
      prompt: z.string().min(1).max(300),
      correct: z.string().min(1).max(120),
      pre: z.string().min(1).max(120),
      post: z.string().min(1).max(120),
      preCorrect: z.boolean(),
      postCorrect: z.boolean(),
    }),
  ),
});

/**
 * A participant's study (P-7.3). The questions come without answers and only while a test is
 * open; scores and correct answers come only once the study is done (user-study.md §1).
 */
const studyStateSchema = z
  .strictObject({
    type: z.literal('STUDY_STATE'),
    code: studyCodeSchema,
    stage: studyStageSchema,
    /** Mode of the study game once played; decides the Team survey items. */
    gameMode: modeSchema.nullable(),
    questions: z.array(studyQuestionSchema).max(20),
    result: studyResultSchema.nullable(),
  })
  .superRefine((msg, ctx) => {
    const testing = msg.stage === 'PRE' || msg.stage === 'POST';
    if (!testing && msg.questions.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['questions'],
        message: 'questions only during a test',
      });
    }
    if ((msg.stage === 'DONE') !== (msg.result !== null)) {
      ctx.addIssue({ code: 'custom', path: ['result'], message: 'result only when done' });
    }
  });

export const serverMessageSchema = z.discriminatedUnion('type', [
  /**
   * First message on every connection. The client keeps the token and reconnects with it to
   * get its seat back (rules.md §10, T-S-06). Not in the original §5 list.
   */
  z.strictObject({
    type: z.literal('WELCOME'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    token: z.string().min(16).max(128),
  }),
  z.strictObject({
    type: z.literal('ROOM_STATE'),
    stateVersion: stateVersionSchema,
    room: roomSchema,
    you: z.strictObject({
      seat: z.union([seatSchema, z.literal('SPECTATOR'), z.null()]),
      host: z.boolean(),
    }),
  }),
  z.strictObject({
    type: z.literal('GAME_VIEW'),
    stateVersion: stateVersionSchema,
    view: gameViewSchema,
    clocks: clocksSchema,
  }),
  z.strictObject({
    type: z.literal('EVENT'),
    stateVersion: stateVersionSchema,
    events: z.array(gameEventSchema),
  }),
  z.strictObject({
    type: z.literal('CHAT'),
    from: seatSchema,
    name: playerNameSchema,
    text: chatTextSchema,
    at: count,
  }),
  z.strictObject({ type: z.literal('EMOTE'), from: seatSchema, emote: emoteSchema, at: count }),
  z.strictObject({
    type: z.literal('ERROR'),
    code: errorCodeSchema,
    message: z.string().max(200),
  }),
  z.strictObject({ type: z.literal('PONG'), t: z.number() }),
  z.strictObject({ type: z.literal('ROOM_LIST'), rooms: z.array(roomSummarySchema) }),
  // ---- accounts (P-6.1) ----
  /**
   * The session is signed in. The client keeps authToken (it proves who you are, not which seat
   * you hold) and sends it back in RESUME_LOGIN after a reload.
   */
  z.strictObject({
    type: z.literal('SIGNED_IN'),
    account: z.strictObject({ name: z.string().min(1).max(24) }),
    authToken: z.string().min(8).max(200),
  }),
  z.strictObject({ type: z.literal('SIGNED_OUT') }),
  z.strictObject({
    type: z.literal('LEADERBOARD'),
    mode: modeSchema,
    rows: z.array(leaderboardRowSchema),
  }),
  z.strictObject({
    type: z.literal('PROFILE'),
    name: z.string().min(1).max(24),
    stats: z.strictObject({ SOLO: modeStatsSchema, TEAM: modeStatsSchema }),
    history: z.array(historyEntrySchema),
  }),
  /** Sent to each account in a rated match once it is saved, for the result screen. */
  z.strictObject({
    type: z.literal('RATING_CHANGE'),
    mode: modeSchema,
    before: z.number().int(),
    after: z.number().int(),
  }),
  studyStateSchema,
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type ServerMessageType = ServerMessage['type'];
export type ErrorCode = z.infer<typeof errorCodeSchema>;
export type Room = z.infer<typeof roomSchema>;
export type RoomSummary = z.infer<typeof roomSummarySchema>;
export type LeaderboardRow = z.infer<typeof leaderboardRowSchema>;
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
export type ModeStats = z.infer<typeof modeStatsSchema>;
export type Clocks = z.infer<typeof clocksSchema>;
export type StudyQuestionView = z.infer<typeof studyQuestionSchema>;
export type StudyResult = z.infer<typeof studyResultSchema>;
