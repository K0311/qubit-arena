import { randomInt } from 'node:crypto';
import {
  applyAction,
  botAction,
  createGame,
  createTutorialGame,
  mulberry32,
  viewFor,
  type Action,
  type BotLevel,
  type GameEvent,
  type GameState,
  type Mode,
  type PlayerId,
  type Side,
} from '@qa/engine';
import {
  encodeMessage,
  parseClientMessage,
  PROTOCOL_VERSION,
  type ClientMessage,
  type Emote,
  type ErrorCode,
  type RoomSettings,
  type ServerMessage,
} from '@qa/protocol';
import { Accounts, type SignedIn } from './accounts/accounts';
import { MemoryStore } from './accounts/memory-store';
import type { MatchSeat } from './accounts/store';
import { newRoomCode, newSeed, newToken } from './random';
import { LIMITS, newLimiter, type Limiter, type Limits } from './rate-limit';
import { Room, roomConfig, type Connection, type Session } from './room';
import { realScheduler, type Scheduler } from './scheduler';
import {
  finishGame,
  finishTutorial,
  giveConsent,
  newStudy,
  studyState,
  submitSurvey,
  submitTest,
  type StudyFailure,
  type StudyRecord,
} from './study/study';
import type { TestHooks } from './test-hooks';

export type GameServerOptions = {
  scheduler?: Scheduler;
  /** Sees every outgoing message before it is encoded; tests audit it (T-S-03). */
  onSend?: (session: Session, msg: ServerMessage) => void;
  /** How long a disconnected seat waits before a bot plays for it (rules.md §10: 30 s). */
  botDelayMs?: number;
  /** A bot waits this long before each move so people can follow it. */
  botThinkMs?: number;
  /** Flood limits per connection (defaults in rate-limit.ts). */
  limits?: Limits;
  /** Fixed seed and deck for end-to-end tests; only set from NODE_ENV=test (test-hooks.ts). */
  testHooks?: TestHooks;
  /** Accounts, match history and ratings (P-6.1). Default: in memory, lost on restart. */
  accounts?: Accounts;
  /** Wall clock for saved match times; the scheduler's clock may be a test clock. */
  wallClock?: () => number;
};

/** Rows sent for GET_LEADERBOARD and matches for GET_PROFILE. */
export const LEADERBOARD_SIZE = 50;
export const HISTORY_SIZE = 20;

/** rules.md §13 [OPEN] item 3 default. */
export const BOT_DELAY_MS = 30_000;

/**
 * How long a bot waits before each move. Longer than the client's longest move animation
 * (about 2.4 s: Measure, or a CNOT into the fog), so people see the last move land first.
 */
export const BOT_THINK_MS = 2_500;
/** Bot greetings wait until the opening roll has played on screen. */
export const BOT_EMOTE_MS = 1_500;

type Failure = { code: ErrorCode; message: string };
const fail = (code: ErrorCode, message: string): Failure => ({ code, message });

/**
 * Lobby, rooms and matches (architecture.md §6), independent of the transport so the same
 * logic runs behind `ws` and in tests. The client only sends intents; every rule runs in
 * @qa/engine here, and each connection only ever gets its own viewFor() (rules.md §9).
 */
export class GameServer {
  readonly scheduler: Scheduler;
  private readonly onSend: GameServerOptions['onSend'];
  private readonly botDelayMs: number;
  private readonly botThinkMs: number;
  private readonly limits: Limits;
  private readonly testHooks: TestHooks | undefined;
  private readonly sessions = new Map<string, Session>();
  private readonly limiters = new WeakMap<Session, Limiter>();
  private readonly rooms = new Map<string, Room>();
  private nextSessionId = 1;
  private readonly accounts: Accounts;
  private readonly wallClock: () => number;
  /** User-study participants seen since start (P-7.3); the store has every one. */
  private readonly studies = new Map<string, StudyRecord>();
  private readonly studyLoads = new Map<string, Promise<StudyRecord>>();
  /** Database work in flight; idle() waits for it (tests, shutdown). */
  private readonly pending = new Set<Promise<void>>();

  constructor(options: GameServerOptions = {}) {
    this.scheduler = options.scheduler ?? realScheduler();
    this.onSend = options.onSend;
    this.botDelayMs = options.botDelayMs ?? BOT_DELAY_MS;
    this.botThinkMs = options.botThinkMs ?? BOT_THINK_MS;
    this.limits = options.limits ?? LIMITS;
    this.testHooks = options.testHooks;
    this.wallClock = options.wallClock ?? Date.now;
    this.accounts =
      options.accounts ??
      new Accounts(new MemoryStore(), { secret: newToken() + newToken(), now: this.wallClock });
  }

  /** Resolves once every database call started so far (and any it started) has finished. */
  async idle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }

  /**
   * Run account work off the message path. The game never waits for the database: a failure
   * is logged and reported to `session` as SERVER_ERROR, and play goes on.
   */
  private background(session: Session | null, work: () => Promise<void>): void {
    const p = work()
      .catch((e: unknown) => {
        console.error('[accounts]', e);
        if (session) this.error(session, fail('SERVER_ERROR', 'account service unavailable'));
      })
      .finally(() => this.pending.delete(p));
    this.pending.add(p);
  }

  // ---- connection layer ------------------------------------------------------------------

  /** A known token gets its old session back, seat included (rules.md §10, T-S-06). */
  connect(conn: Connection, token?: string): Session {
    const known = token ? this.sessions.get(token) : undefined;
    if (known) {
      this.reattach(known, conn);
      return known;
    }
    const session: Session = {
      id: this.nextSessionId++,
      token: newToken(),
      name: 'Player',
      conn,
      room: null,
      account: null,
      study: null,
    };
    this.sessions.set(session.token, session);
    this.send(session, {
      type: 'WELCOME',
      protocolVersion: PROTOCOL_VERSION,
      token: session.token,
    });
    return session;
  }

  private reattach(session: Session, conn: Connection): void {
    const old = session.conn;
    session.conn = conn;
    // A second tab with the same token takes over; the old socket's close is then ignored.
    old?.close();
    this.send(session, {
      type: 'WELCOME',
      protocolVersion: PROTOCOL_VERSION,
      token: session.token,
    });
    const room = session.room;
    if (!room) return;
    const p = room.seatOf(session);
    if (p) this.seatBack(room, p);
    this.broadcastRoom(room);
    this.sendView(room, session);
  }

  /** The socket closed. Only acts if `conn` is still the session's live connection. */
  disconnect(session: Session, conn: Connection): void {
    if (session.conn !== conn) return;
    session.conn = null;
    const room = session.room;
    if (!room) {
      this.sessions.delete(session.token);
      return;
    }
    if (room.status === 'PLAYING' && room.seatOf(session)) {
      // rules.md §10: a player who disconnects keeps their seat.
      const p = room.seatOf(session);
      if (p) this.onSeatLost(room, p);
      this.broadcastRoom(room);
      return;
    }
    this.leaveRoom(session);
    this.sessions.delete(session.token);
  }

  receive(session: Session, raw: string): void {
    const parsed = parseClientMessage(raw);
    // PING stays free so a throttled client can still keep its connection alive.
    const isPing = parsed.ok && parsed.msg.type === 'PING';
    if (!isPing && !this.limiter(session).messages.take(this.scheduler.now())) {
      this.error(session, fail('RATE_LIMITED', 'too many messages'));
      return;
    }
    if (!parsed.ok) {
      this.error(session, fail('BAD_MESSAGE', parsed.error));
      return;
    }
    const problem = this.handle(session, parsed.msg);
    if (problem) this.error(session, problem);
  }

  private limiter(session: Session): Limiter {
    let l = this.limiters.get(session);
    if (!l) {
      l = newLimiter(this.scheduler.now(), this.limits);
      this.limiters.set(session, l);
    }
    return l;
  }

  // ---- messages --------------------------------------------------------------------------

  private handle(session: Session, msg: ClientMessage): Failure | void {
    switch (msg.type) {
      case 'PING':
        this.send(session, { type: 'PONG', t: msg.t });
        return;
      case 'CREATE_ROOM': {
        const problem = this.leaveForNewRoom(session);
        if (problem) return problem;
        session.name = this.nameFor(session, msg.playerName);
        const room = this.newRoom(
          msg.mode,
          msg.visibility,
          msg.name,
          roomConfig(msg.mode, msg.settings),
        );
        if (msg.settings?.botLevel) room.botLevel = msg.settings.botLevel;
        this.sit(room, session, 'P1', false);
        room.host = session;
        this.broadcastRoom(room);
        return;
      }
      case 'JOIN_ROOM':
        return this.join(session, msg.code, msg.role, msg.playerName);
      case 'QUICK_MATCH':
        return this.quickMatch(session, msg.mode, msg.playerName);
      case 'TAKE_SEAT': {
        const room = session.room;
        if (!room) return fail('NOT_IN_ROOM', 'join a room first');
        if (room.status !== 'WAITING') return fail('GAME_IN_PROGRESS', 'seats are locked');
        if (!room.seats.has(msg.seat))
          return fail('BAD_MESSAGE', `${room.mode} has no seat ${msg.seat}`);
        const seat = room.seats.get(msg.seat);
        if (seat?.session === session) return;
        if (seat) return fail('SEAT_TAKEN', `${msg.seat} is taken`);
        this.unseat(room, session);
        this.sit(room, session, msg.seat, false);
        this.broadcastRoom(room);
        return;
      }
      case 'READY': {
        const room = session.room;
        const p = room?.seatOf(session);
        if (!room || !p) return fail('NOT_SEATED', 'take a seat first');
        if (room.status !== 'WAITING') return fail('GAME_IN_PROGRESS', 'the game has started');
        const seat = room.seats.get(p);
        if (seat) seat.ready = msg.ready;
        this.broadcastRoom(room);
        return;
      }
      case 'START_GAME': {
        const room = session.room;
        if (!room) return fail('NOT_IN_ROOM', 'join a room first');
        if (room.host !== session) return fail('NOT_HOST', 'only the host can start');
        if (room.status !== 'WAITING') return fail('GAME_IN_PROGRESS', 'the game has started');
        const seats = [...room.seats.values()];
        if (!seats.every((s) => s?.ready)) {
          return fail('NOT_ALL_READY', 'every seat must be filled and ready');
        }
        return this.startGame(room);
      }
      case 'PLAY_CARD':
        return this.act(session, (player) => ({ type: 'PLAY_CARD', player, cardId: msg.cardId }));
      case 'CHALLENGE_ANSWER':
        return this.act(session, (player) => ({
          type: 'CHALLENGE_ANSWER',
          player,
          questionId: msg.questionId,
          choice: msg.choice,
        }));
      case 'CHAT':
        return this.chat(session, msg.text);
      case 'EMOTE':
        return this.emote(session, msg.emote);
      case 'LIST_ROOMS': {
        const rooms = [...this.rooms.values()]
          .filter((r) => r.visibility === 'PUBLIC' && r.status !== 'FINISHED')
          .filter((r) => !msg.mode || r.mode === msg.mode)
          .map((r) => r.summary());
        this.send(session, { type: 'ROOM_LIST', rooms });
        return;
      }
      case 'UPDATE_SETTINGS':
        return this.updateSettings(session, msg.settings);
      case 'REMATCH':
        return this.rematch(session);
      case 'ADD_BOT':
        return this.addBot(session, msg.seat);
      case 'REMOVE_BOT':
        return this.removeBot(session, msg.seat);
      case 'BOT_GAME':
        return this.botGame(session, msg.mode, msg.playerName, msg.level ?? 'NORMAL');
      case 'TUTORIAL':
        return this.tutorialGame(session, msg.lesson, msg.playerName);
      case 'LEAVE':
        if (!session.room) return fail('NOT_IN_ROOM', 'not in a room');
        this.leaveRoom(session);
        return;
      case 'REGISTER':
        return this.signIn(session, async () => {
          const res = await this.accounts.register(msg.name, msg.password);
          return res === 'NAME_TAKEN' ? fail('NAME_TAKEN', 'that name is taken') : res;
        });
      case 'LOGIN':
        return this.signIn(session, async () => {
          const res = await this.accounts.login(msg.name, msg.password);
          return res ?? fail('BAD_LOGIN', 'wrong name or password');
        });
      case 'RESUME_LOGIN':
        return this.signIn(session, async () => {
          const res = await this.accounts.resume(msg.authToken);
          return res ?? fail('BAD_LOGIN', 'sign in again');
        });
      case 'LOGOUT':
        session.account = null;
        this.send(session, { type: 'SIGNED_OUT' });
        return;
      case 'GET_LEADERBOARD':
        this.background(session, async () => {
          const rows = await this.accounts.store.leaderboard(msg.mode, LEADERBOARD_SIZE);
          this.send(session, { type: 'LEADERBOARD', mode: msg.mode, rows });
        });
        return;
      case 'STUDY_START':
        this.background(session, async () => {
          const record = await this.loadStudy(msg.code.toUpperCase());
          session.study = record.code;
          this.send(session, studyState(record));
        });
        return;
      case 'STUDY_CONSENT':
        return this.studyStep(session, (r, now) => giveConsent(r, msg.background, now));
      case 'STUDY_ANSWERS':
        return this.studyStep(session, (r, now) => submitTest(r, msg.test, msg.answers, now));
      case 'STUDY_TUTORIAL_DONE':
        return this.studyStep(session, (r, now) => finishTutorial(r, now));
      case 'STUDY_SURVEY':
        return this.studyStep(session, (r, now) =>
          submitSurvey(r, { likert: msg.likert, open: msg.open }, now),
        );
      case 'GET_PROFILE': {
        const account = session.account;
        if (!account) return fail('NOT_SIGNED_IN', 'sign in to see your profile');
        this.background(session, async () => {
          const [stats, history] = await Promise.all([
            this.accounts.store.stats(account.id),
            this.accounts.store.history(account.id, HISTORY_SIZE),
          ]);
          this.send(session, {
            type: 'PROFILE',
            name: account.name,
            stats,
            history: history.map((h) => ({ ...h, endedAt: h.endedAt.getTime() })),
          });
        });
        return;
      }
    }
  }

  // ---- user study (P-7.3) -----------------------------------------------------------------

  /** A participant's record, for tests and the export (P-7.4). */
  async studyRecord(code: string): Promise<StudyRecord | null> {
    return this.studies.get(code) ?? (await this.accounts.store.getStudy(code));
  }

  /**
   * Every participant's latest record, for the export (P-7.4). Saves in flight finish first,
   * and the cache wins over the database in case one of them failed.
   */
  async studyRecords(): Promise<StudyRecord[]> {
    await this.idle();
    const all = new Map((await this.accounts.store.listStudies()).map((r) => [r.code, r]));
    for (const [code, r] of this.studies) all.set(code, r);
    return [...all.values()];
  }

  /** The cached record, or the saved one, or a new one; two tabs asking at once share a load. */
  private loadStudy(code: string): Promise<StudyRecord> {
    const cached = this.studies.get(code);
    if (cached) return Promise.resolve(cached);
    let load = this.studyLoads.get(code);
    if (!load) {
      load = (async () => {
        const saved = await this.accounts.store.getStudy(code);
        const record = saved ?? newStudy(code, new Date(this.wallClock()), randomInt);
        if (!saved) await this.accounts.store.saveStudy(record);
        this.studies.set(code, record);
        return record;
      })().finally(() => this.studyLoads.delete(code));
      this.studyLoads.set(code, load);
    }
    return load;
  }

  /** Steps run on the cached record at once; the save follows in the background. */
  private studyStep(
    session: Session,
    step: (r: StudyRecord, now: Date) => StudyRecord | StudyFailure,
  ): Failure | void {
    const record = session.study ? this.studies.get(session.study) : undefined;
    if (!record) return fail('WRONG_PHASE', 'start the study with your participant code first');
    const next = step(record, new Date(this.wallClock()));
    if ('message' in next) return next;
    this.saveStudy(next);
  }

  private saveStudy(record: StudyRecord): void {
    this.studies.set(record.code, record);
    for (const s of this.sessions.values()) {
      if (s.study === record.code) this.send(s, studyState(record));
    }
    this.background(null, () => this.accounts.store.saveStudy(record));
  }

  /** A finished game (never a tutorial) moves its players' studies on to the post-test. */
  private recordStudyGames(room: Room): void {
    const state = room.state;
    const start = room.match;
    if (!state || !start || room.tutorial !== null || !state.winner || !state.endReason) return;
    for (const [seat, session] of start.sessions) {
      const record = session.study ? this.studies.get(session.study) : undefined;
      if (!record) continue;
      const next = finishGame(record, {
        mode: room.mode,
        side: room.sideOf(seat),
        // The scheduler's clock, not the wall clock: it is the one the game's timers run on.
        durationMs: this.scheduler.now() - start.startedTick,
        blueScore: state.score.BLUE,
        redScore: state.score.RED,
        winner: state.winner,
        endReason: state.endReason,
        challenge: state.log.some((e) => e.type === 'CHALLENGE_STARTED'),
        finishedAt: new Date(this.wallClock()).toISOString(),
      });
      if (next) this.saveStudy(next);
    }
  }

  // ---- accounts (P-6.1) ------------------------------------------------------------------

  /** A signed-in player always plays under the account name, so the leaderboard name is theirs. */
  private nameFor(session: Session, wanted: string): string {
    return session.account?.name ?? wanted;
  }

  private signIn(session: Session, attempt: () => Promise<SignedIn | Failure>): Failure | void {
    if (!this.limiter(session).auth.take(this.scheduler.now())) {
      return fail('RATE_LIMITED', 'too many sign-in attempts; wait a minute');
    }
    this.background(session, async () => {
      const res = await attempt();
      if ('code' in res) {
        this.error(session, res);
        return;
      }
      const { user, authToken } = res;
      session.account = { id: user.id, name: user.name };
      this.send(session, { type: 'SIGNED_IN', account: { name: user.name }, authToken });
      // In a room that has not started, the seat shows the account name at once.
      const room = session.room;
      if (room && room.status === 'WAITING') {
        session.name = user.name;
        this.broadcastRoom(room);
      }
    });
  }

  /**
   * Save a finished match (not a tutorial, and only if an account played) and tell every
   * account in a rated match its new rating. Uses the seats as they were at kickoff.
   */
  private recordMatch(room: Room): void {
    const state = room.state;
    const start = room.match;
    if (!state || !start || room.tutorial !== null || !state.winner || !state.endReason) return;
    if (start.seats.every((s) => s.userId === null)) return;
    const endedAt = new Date(this.wallClock());
    this.background(null, async () => {
      const saved = await this.accounts.store.saveMatch({
        mode: room.mode,
        startedAt: start.startedAt,
        endedAt,
        endReason: state.endReason!,
        blueScore: state.score.BLUE,
        redScore: state.score.RED,
        winner: state.winner!,
        seats: start.seats,
      });
      if (!saved.rated) return;
      for (const s of saved.seats) {
        const session = start.sessions.get(s.seat);
        if (!session || s.ratingBefore === null || s.ratingAfter === null) continue;
        this.send(session, {
          type: 'RATING_CHANGE',
          mode: room.mode,
          before: s.ratingBefore,
          after: s.ratingAfter,
        });
      }
    });
  }

  private updateSettings(session: Session, settings: RoomSettings): Failure | void {
    const room = session.room;
    if (!room) return fail('NOT_IN_ROOM', 'join a room first');
    if (room.host !== session) return fail('NOT_HOST', 'only the host can change settings');
    if (room.status !== 'WAITING') return fail('GAME_IN_PROGRESS', 'the game has started');
    // The bot level is a room setting, not part of the game config (P-6.4).
    const { botLevel, ...rules } = settings;
    if (botLevel) room.botLevel = botLevel;
    const next = { ...room.config, ...rules };
    const cards = Object.values(next.deckCounts).reduce((a, b) => a + b, 0);
    const needed = room.seatIds().length * next.handSize;
    if (cards < needed) {
      return fail('BAD_MESSAGE', `deck has ${cards} cards; ${room.mode} needs at least ${needed}`);
    }
    room.config = next;
    // Everyone must see the new settings before they are ready again.
    for (const seat of room.seats.values()) if (seat && !seat.addedBot) seat.ready = false;
    this.broadcastRoom(room);
  }

  // ---- Bot Arena -------------------------------------------------------------------------

  /** Host only, before the game: a bot (rules.md §10) sits in a free seat, ready. */
  private addBot(session: Session, wanted?: PlayerId): Failure | void {
    const room = session.room;
    if (!room) return fail('NOT_IN_ROOM', 'join a room first');
    if (room.host !== session) return fail('NOT_HOST', 'only the host can add bots');
    if (room.status !== 'WAITING') return fail('GAME_IN_PROGRESS', 'seats are locked');
    const seat = wanted ?? room.freeSeat();
    if (!seat) return fail('ROOM_FULL', 'no free seat');
    if (!room.seats.has(seat)) return fail('BAD_MESSAGE', `${room.mode} has no seat ${seat}`);
    if (room.seats.get(seat)) return fail('SEAT_TAKEN', `${seat} is taken`);
    this.seatBot(room, seat);
    this.broadcastRoom(room);
  }

  private removeBot(session: Session, seat: PlayerId): Failure | void {
    const room = session.room;
    if (!room) return fail('NOT_IN_ROOM', 'join a room first');
    if (room.host !== session) return fail('NOT_HOST', 'only the host can remove bots');
    if (room.status !== 'WAITING') return fail('GAME_IN_PROGRESS', 'seats are locked');
    if (!room.seats.get(seat)?.addedBot) return fail('BAD_MESSAGE', `${seat} is not a bot`);
    room.seats.set(seat, null);
    this.broadcastRoom(room);
  }

  /** Bot Arena shortcut: a private room, you in P1, bots in every other seat, started now. */
  private botGame(session: Session, mode: Mode, name: string, level: BotLevel): Failure | void {
    const problem = this.leaveForNewRoom(session);
    if (problem) return problem;
    session.name = this.nameFor(session, name);
    const room = this.newRoom(mode, 'PRIVATE', 'Bot Arena', roomConfig(mode));
    room.botLevel = level;
    this.sit(room, session, 'P1', true);
    room.host = session;
    for (const p of room.seatIds()) if (p !== 'P1') this.seatBot(room, p);
    return this.startGame(room);
  }

  /**
   * Tutorial (rules.md §11, ui-spec §11): a private Solo room, the learner in P1 and the random
   * bot in P2. The lesson deck gives the bot only I cards, so it never moves the ball.
   */
  private tutorialGame(session: Session, lesson: number, name: string): Failure | void {
    const problem = this.leaveForNewRoom(session);
    if (problem) return problem;
    session.name = this.nameFor(session, name);
    const room = this.newRoom('SOLO', 'PRIVATE', `Tutorial ${lesson}`, roomConfig('SOLO'));
    room.tutorial = lesson;
    room.botLevel = 'EASY';
    this.sit(room, session, 'P1', true);
    room.host = session;
    this.seatBot(room, 'P2');
    return this.startGame(room);
  }

  /** A stand-in session with no socket: never in `sessions`, so nobody can reconnect as it. */
  private seatBot(room: Room, p: PlayerId): void {
    const bot: Session = {
      id: this.nextSessionId++,
      token: `bot:${room.code}:${p}`,
      name: `Q-Bot ${p}`,
      conn: null,
      room,
      account: null,
      study: null,
    };
    room.seats.set(p, { session: bot, ready: true, left: false, bot: true, addedBot: true });
  }

  private join(
    session: Session,
    code: string,
    role: 'PLAYER' | 'SPECTATOR',
    name: string,
  ): Failure | void {
    const room = this.rooms.get(code);
    if (!room) return fail('ROOM_NOT_FOUND', `no room ${code}`);
    if (session.room === room) return fail('BAD_MESSAGE', 'already in this room');
    const mine = room.seatOf(session);
    if (role === 'PLAYER' && room.status === 'PLAYING' && mine) {
      // Back to the seat they left during the game (rules.md §10: until they return).
      const problem = this.leaveForNewRoom(session);
      if (problem) return problem;
      session.room = room;
      this.seatBack(room, mine);
      this.broadcastRoom(room);
      this.sendView(room, session);
      return;
    }
    if (role === 'PLAYER') {
      if (room.status !== 'WAITING') return fail('GAME_IN_PROGRESS', 'join as a spectator');
      const seat = room.freeSeat();
      if (!seat) return fail('ROOM_FULL', 'no free seat');
      const problem = this.leaveForNewRoom(session);
      if (problem) return problem;
      session.name = this.nameFor(session, name);
      this.sit(room, session, seat, room.quick);
    } else {
      const problem = this.leaveForNewRoom(session);
      if (problem) return problem;
      session.name = this.nameFor(session, name);
      room.spectators.add(session);
      session.room = room;
    }
    this.broadcastRoom(room);
    if (room.state) this.sendView(room, session);
    this.maybeQuickStart(room);
  }

  private quickMatch(session: Session, mode: Mode, name: string): Failure | void {
    const open = [...this.rooms.values()].find(
      (r) => r.quick && r.mode === mode && r.status === 'WAITING' && !r.isFull(),
    );
    if (open) return this.join(session, open.code, 'PLAYER', name);
    const problem = this.leaveForNewRoom(session);
    if (problem) return problem;
    session.name = this.nameFor(session, name);
    const room = this.newRoom(mode, 'PUBLIC', 'Quick match', roomConfig(mode), true);
    this.sit(room, session, 'P1', true);
    room.host = session;
    this.broadcastRoom(room);
  }

  private chat(session: Session, text: string): Failure | void {
    const room = session.room;
    const from = room?.seatOf(session);
    if (!room || !from) return fail('NOT_SEATED', 'only players can chat');
    if (!this.limiter(session).chat.take(this.scheduler.now())) {
      return fail('RATE_LIMITED', 'too many chat messages');
    }
    // rules.md §9: team chat is seen by that team only (in Solo the team is one player).
    const side = room.sideOf(from);
    const msg: ServerMessage = {
      type: 'CHAT',
      from,
      name: session.name,
      text,
      at: this.scheduler.now(),
    };
    for (const [p, seat] of room.seats) {
      if (seat && room.isConnected(seat) && room.sideOf(p) === side) this.send(seat.session, msg);
    }
  }

  private emote(session: Session, emote: Emote): Failure | void {
    const room = session.room;
    const from = room?.seatOf(session);
    if (!room || !from) return fail('NOT_SEATED', 'only players can send emotes');
    // Same bucket as chat: one flood limit for everything people type or click to talk.
    if (!this.limiter(session).chat.take(this.scheduler.now())) {
      return fail('RATE_LIMITED', 'too many emotes');
    }
    this.broadcastEmote(room, from, emote);
  }

  /** rules.md §9: emotes are a fixed set, so unlike chat everyone in the room may see them. */
  private broadcastEmote(room: Room, from: PlayerId, emote: Emote): void {
    const msg: ServerMessage = { type: 'EMOTE', from, emote, at: this.scheduler.now() };
    for (const s of room.members()) this.send(s, msg);
  }

  /**
   * Bot Arena bots greet and say GG, so a game against bots feels like one against people.
   * Only bots the host added: a bot standing in for a dropped player does not speak for them.
   * Tutorial bots stay quiet so nothing talks over the coach.
   */
  private botsEmote(room: Room, emote: Emote): void {
    if (room.tutorial !== null) return;
    const bots = [...room.seats].filter(([, seat]) => seat?.addedBot).map(([p]) => p);
    if (bots.length === 0) return;
    this.scheduler.set(() => {
      // The room may have closed or started over in the meantime.
      if (this.rooms.get(room.code) !== room) return;
      for (const p of bots) this.broadcastEmote(room, p, emote);
    }, BOT_EMOTE_MS);
  }

  // ---- rooms -----------------------------------------------------------------------------

  private newRoom(
    mode: Mode,
    visibility: 'PUBLIC' | 'PRIVATE',
    name: string,
    config: ReturnType<typeof roomConfig>,
    quick = false,
  ): Room {
    const code = newRoomCode((c) => this.rooms.has(c));
    const room = new Room(code, name, mode, visibility, config, quick);
    this.rooms.set(code, room);
    return room;
  }

  private sit(room: Room, session: Session, p: PlayerId, ready: boolean): void {
    room.spectators.delete(session);
    room.seats.set(p, { session, ready, left: false, bot: false, addedBot: false });
    session.room = room;
  }

  private unseat(room: Room, session: Session): void {
    const p = room.seatOf(session);
    if (p) room.seats.set(p, null);
    room.spectators.delete(session);
  }

  /** Before moving rooms: a player in a running game must not abandon it silently. */
  private leaveForNewRoom(session: Session): Failure | void {
    const room = session.room;
    if (!room) return;
    if (room.status === 'PLAYING' && room.seatOf(session)) {
      return fail('GAME_IN_PROGRESS', 'leave your game first');
    }
    this.leaveRoom(session);
  }

  leaveRoom(session: Session): void {
    const room = session.room;
    if (!room) return;
    session.room = null;
    const p = room.seatOf(session);
    if (room.status === 'PLAYING' && p) {
      // The seat stays in the game (rules.md §10); only this session stops watching it.
      const seat = room.seats.get(p);
      if (seat) seat.left = true;
      this.onSeatLost(room, p);
    } else {
      this.unseat(room, session);
    }
    if (room.host === session) {
      room.host =
        [...room.seats.values()].find((s) => s && !s.left && !s.addedBot)?.session ?? null;
    }
    if (room.isEmpty()) {
      this.closeRoom(room);
      return;
    }
    this.broadcastRoom(room);
  }

  /** A seat's human is gone (disconnected or left): a bot takes over after the delay. */
  private onSeatLost(room: Room, p: PlayerId): void {
    if (room.status !== 'PLAYING') return;
    this.scheduler.clear(room.timers.seats.get(p));
    room.timers.seats.set(
      p,
      this.scheduler.set(() => {
        room.timers.seats.delete(p);
        const seat = room.seats.get(p);
        if (!seat || room.status !== 'PLAYING') return;
        seat.bot = true;
        this.broadcastRoom(room);
        this.scheduleBot(room);
      }, this.botDelayMs),
    );
    // The last human of a side leaving can free a teammate's bot for the Challenge.
    this.scheduleBot(room);
  }

  /** The human is back: cancel the pending bot or stop the running one. */
  private seatBack(room: Room, p: PlayerId): void {
    const seat = room.seats.get(p);
    if (!seat) return;
    this.scheduler.clear(room.timers.seats.get(p));
    room.timers.seats.delete(p);
    seat.left = false;
    seat.bot = false;
    // Stops this seat's bot, and a teammate's bot in the Challenge (rules.md §8.1).
    this.scheduleBot(room);
  }

  private closeRoom(room: Room): void {
    // Disconnected players' sessions only existed to get back into this room.
    for (const seat of room.seats.values()) {
      if (seat && seat.session.room === room && !seat.session.conn) {
        seat.session.room = null;
        this.sessions.delete(seat.session.token);
      }
    }
    this.stopClocks(room);
    for (const t of room.timers.seats.values()) this.scheduler.clear(t);
    room.timers.seats.clear();
    this.rooms.delete(room.code);
  }

  /**
   * Play Again (ui-spec §10): the finished room goes back to WAITING with the same seats.
   * Seats that were left or taken over by a bot open up; no human is ready, so everyone presses
   * Ready again before the host starts. That is the rematch vote. Bots the host added stay.
   */
  private rematch(session: Session): Failure | void {
    const room = session.room;
    const me = room?.seatOf(session);
    if (!room || !me) return fail('NOT_SEATED', 'only players can ask for a rematch');
    if (room.status !== 'FINISHED') return fail('GAME_IN_PROGRESS', 'the game is not over');
    this.stopClocks(room);
    for (const t of room.timers.seats.values()) this.scheduler.clear(t);
    room.timers.seats.clear();
    for (const [p, seat] of room.seats) {
      if (!seat) continue;
      if (seat.addedBot) {
        seat.ready = true;
        continue;
      }
      if (seat.left || seat.bot) {
        room.seats.set(p, null);
        if (seat.session.room === room && !seat.session.conn) {
          seat.session.room = null;
          this.sessions.delete(seat.session.token);
        }
        continue;
      }
      seat.ready = false;
    }
    const hostSeated = [...room.seats.values()].some((s) => s?.session === room.host);
    if (!hostSeated) room.host = session;
    room.state = null;
    room.rng = null;
    room.status = 'WAITING';
    this.broadcastRoom(room);
  }

  private maybeQuickStart(room: Room): void {
    if (room.quick && room.status === 'WAITING' && room.isFull()) this.startGame(room);
  }

  // ---- game ------------------------------------------------------------------------------

  private startGame(room: Room): Failure | void {
    const hooks = this.testHooks;
    const config = hooks?.deckCounts
      ? { ...room.config, deckCounts: hooks.deckCounts }
      : room.config;
    const cards = Object.values(config.deckCounts).reduce((a, b) => a + b, 0);
    if (cards < room.seats.size * config.handSize) {
      return fail('BAD_MESSAGE', `the deck has ${cards} cards, too few to deal every seat`);
    }
    // One seeded RNG per match; the seed stays in this closure (architecture.md §6).
    room.rng = mulberry32(hooks?.seed ?? newSeed());
    const { state, events } =
      room.tutorial === null
        ? createGame(config, room.rng)
        : createTutorialGame(room.tutorial, room.config);
    room.state = state;
    room.status = 'PLAYING';
    room.match = this.matchStart(room);
    // The lesson deck replaces the room's deck counts, so the room shows what is really in play.
    if (room.tutorial !== null) room.config = state.config;
    this.broadcastRoom(room);
    if (room.tutorial !== null) {
      // A learner reads the coach at their own pace: no game clock and no turn timer.
      room.clock.gameStoppedMs = room.config.timeLimitMs;
      room.clock.logGameMs = [];
      this.pushGame(room, events);
      this.scheduleBot(room);
      return;
    }
    // Game clock (rules.md §8 item 2); the engine ends the game after the current turn.
    room.clock.gameEndsAt = this.scheduler.now() + room.config.timeLimitMs;
    room.clock.gameStoppedMs = null;
    room.clock.logGameMs = [];
    room.timers.game = this.scheduler.set(() => {
      room.timers.game = undefined;
      this.apply(room, { type: 'TIME_UP' });
    }, room.config.timeLimitMs);
    this.resetTurnTimer(room, events);
    this.pushGame(room, events);
    this.scheduleBot(room);
    this.botsEmote(room, 'HELLO');
  }

  /** Who is in each seat at kickoff, for the saved match (P-6.1). */
  private matchStart(room: Room): Room['match'] {
    const seats: MatchSeat[] = [];
    const sessions = new Map<PlayerId, Session>();
    for (const [p, seat] of room.seats) {
      if (!seat) continue;
      const account = seat.addedBot ? null : seat.session.account;
      seats.push({
        seat: p,
        side: room.sideOf(p),
        name: account?.name ?? seat.session.name,
        userId: account?.id ?? null,
      });
      sessions.set(p, seat.session);
    }
    return {
      startedAt: new Date(this.wallClock()),
      startedTick: this.scheduler.now(),
      seats,
      sessions,
    };
  }

  private act(session: Session, build: (player: PlayerId) => Action): Failure | void {
    const room = session.room;
    if (!room?.state) return fail('WRONG_PHASE', 'no game is running');
    const player = room.seatOf(session);
    if (!player) return fail('NOT_SEATED', 'spectators cannot play');
    return this.apply(room, build(player));
  }

  /** The only path from an action to the game state. */
  private apply(room: Room, action: Action): Failure | void {
    if (!room.state || !room.rng) return fail('WRONG_PHASE', 'no game is running');
    const res = applyAction(room.state, action, room.rng);
    if (res.error) return fail(res.error.code, res.error.message);
    if (res.events.length === 0) return;
    room.state = res.state;
    // Timers first, so the views below already report the new turn's clock.
    this.resetTurnTimer(room, res.events);
    this.pushGame(room, res.events);
    if (res.state.phase === 'FINISHED') {
      room.status = 'FINISHED';
      this.recordMatch(room);
      this.recordStudyGames(room);
      this.botsEmote(room, 'GG');
      if (room.isEmpty()) {
        this.closeRoom(room);
        return;
      }
      this.broadcastRoom(room);
      return;
    }
    this.scheduleBot(room);
  }

  /** Restart the turn timer after every card; stop the clocks when the game is over. */
  private resetTurnTimer(room: Room, events: readonly GameEvent[]): void {
    if (room.tutorial !== null) return;
    const state = room.state;
    if (!state || state.phase === 'FINISHED') {
      this.stopClocks(room);
      return;
    }
    if (state.phase !== 'PLAYING') {
      this.scheduler.clear(room.timers.turn);
      room.timers.turn = undefined;
      room.clock.turnEndsAt = null;
    } else if (!room.timers.turn || events.some((e) => e.type === 'CARD_PLAYED')) {
      this.scheduler.clear(room.timers.turn);
      const player = state.turn;
      // rules.md §6.2: the server plays a card for a silent player.
      room.timers.turn = this.scheduler.set(() => {
        room.timers.turn = undefined;
        this.apply(room, { type: 'TIMEOUT', player });
      }, room.config.turnTimerMs);
      room.clock.turnEndsAt = this.scheduler.now() + room.config.turnTimerMs;
    }
  }

  private gameMsLeft(room: Room): number {
    return room.clock.gameStoppedMs ?? Math.max(0, room.clock.gameEndsAt - this.scheduler.now());
  }

  /** At most one pending bot move per room; recomputed after every change. */
  private scheduleBot(room: Room): void {
    this.scheduler.clear(room.timers.bot);
    room.timers.bot = undefined;
    const state = room.state;
    if (!state || room.status !== 'PLAYING') return;
    const p = this.botDue(room, state);
    if (!p) return;
    room.timers.bot = this.scheduler.set(() => {
      room.timers.bot = undefined;
      if (!room.state || !room.rng || this.botDue(room, room.state) !== p) return;
      const action = botAction(room.state, p, room.rng, room.botLevel);
      if (action) this.apply(room, action);
    }, this.botThinkMs);
  }

  /** The bot seat that should act now, if any. */
  private botDue(room: Room, state: GameState): PlayerId | undefined {
    if (state.phase === 'PLAYING') {
      return room.seats.get(state.turn)?.bot ? state.turn : undefined;
    }
    const answers = state.challenge?.answers;
    if (state.phase !== 'CHALLENGE' || !answers) return undefined;
    for (const [p, seat] of room.seats) {
      const side = room.sideOf(p);
      // rules.md §8.1: a bot answers for its side only when that side has no connected human.
      if (seat?.bot && answers[side] === undefined && !this.hasHuman(room, side)) return p;
    }
    return undefined;
  }

  private hasHuman(room: Room, side: Side): boolean {
    for (const [p, seat] of room.seats) {
      if (seat && !seat.bot && room.sideOf(p) === side && room.isConnected(seat)) return true;
    }
    return false;
  }

  private stopClocks(room: Room): void {
    if (room.state && room.clock.gameStoppedMs === null) {
      room.clock.gameStoppedMs = this.gameMsLeft(room);
    }
    room.clock.turnEndsAt = null;
    for (const key of ['game', 'turn', 'bot'] as const) {
      this.scheduler.clear(room.timers[key]);
      room.timers[key] = undefined;
    }
  }

  // ---- sending ---------------------------------------------------------------------------

  private pushGame(room: Room, events: readonly GameEvent[]): void {
    room.version++;
    const at = this.gameMsLeft(room);
    for (let i = 0; i < events.length; i++) room.clock.logGameMs.push(at);
    const members = room.members();
    if (events.length > 0) {
      for (const s of members) {
        this.send(s, { type: 'EVENT', stateVersion: room.version, events: [...events] });
      }
    }
    for (const s of members) this.sendView(room, s);
  }

  /** Never broadcast one view to everyone: each connection gets its own (architecture.md §5). */
  private sendView(room: Room, session: Session): void {
    const role = room.roleOf(session);
    if (!room.state || !role) return;
    const view = viewFor(room.state, role);
    // The engine's view is deeply readonly; the schema type is not. Same shape (protocol tests).
    const turnEndsAt = room.clock.turnEndsAt;
    const clocks = {
      gameMs: this.gameMsLeft(room),
      turnMs: turnEndsAt === null ? null : Math.max(0, turnEndsAt - this.scheduler.now()),
      logGameMs: room.clock.logGameMs.slice(0, view.log.length),
    };
    this.send(session, {
      type: 'GAME_VIEW',
      stateVersion: room.version,
      view,
      clocks,
    } as ServerMessage);
  }

  private broadcastRoom(room: Room): void {
    room.version++;
    for (const s of room.members()) this.sendRoom(room, s);
  }

  private sendRoom(room: Room, session: Session): void {
    this.send(session, {
      type: 'ROOM_STATE',
      stateVersion: room.version,
      room: room.info(),
      you: { seat: room.roleOf(session), host: room.host === session },
    });
  }

  private error(session: Session, f: Failure): void {
    this.send(session, { type: 'ERROR', code: f.code, message: f.message.slice(0, 200) });
  }

  private send(session: Session, msg: ServerMessage): void {
    this.onSend?.(session, msg);
    session.conn?.send(encodeMessage(msg));
  }

  // ---- for tests and the CLI -------------------------------------------------------------

  room(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  get roomCount(): number {
    return this.rooms.size;
  }
}
