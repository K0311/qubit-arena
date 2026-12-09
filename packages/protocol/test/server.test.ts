import { describe, expect, it } from 'vitest';
import {
  applyAction,
  botAction,
  createGame,
  defaultConfig,
  FIRST_PLAYER,
  mulberry32,
  TURN_ORDER,
  viewFor,
  type GameState,
  type Mode,
  type PlayerId,
} from '@qa/engine';
import {
  encodeMessage,
  parseServerMessage,
  PROTOCOL_VERSION,
  type ServerMessage,
} from '../src/index';

const gameView = (state: GameState, viewer: PlayerId | 'SPECTATOR', stateVersion = 1) => ({
  type: 'GAME_VIEW' as const,
  stateVersion,
  view: viewFor(state, viewer),
  clocks: { gameMs: 600_000, turnMs: 45_000, logGameMs: state.log.map(() => 900_000) },
});

const accept = (msg: unknown) => {
  const res = parseServerMessage(msg);
  if (!res.ok) throw new Error(res.error);
  return res.msg;
};
const reject = (msg: unknown) => expect(parseServerMessage(msg).ok).toBe(false);

/** Plays one bot game and yields every GAME_VIEW and EVENT the server would send. */
function* serverTraffic(mode: Mode, seed: number): Generator<unknown> {
  const rng = mulberry32(seed);
  let state = createGame(defaultConfig(mode), rng).state;
  for (let version = 1; state.phase !== 'FINISHED' && version < 2000; version++) {
    const seat =
      state.phase === 'PLAYING'
        ? state.turn
        : FIRST_PLAYER[mode][state.challenge?.answers.BLUE === undefined ? 'BLUE' : 'RED'];
    const action = botAction(state, seat, rng);
    if (!action) throw new Error('bot had no action');
    const res = applyAction(state, action, rng);
    state = res.state;
    yield { type: 'EVENT', stateVersion: version, events: res.events };
    for (const viewer of [...TURN_ORDER[mode], 'SPECTATOR'] as const) {
      yield gameView(state, viewer, version);
    }
  }
}

describe('server → client messages (architecture.md §5)', () => {
  it.each([
    ['SOLO', 1],
    ['SOLO', 2],
    ['TEAM', 3],
    ['TEAM', 4],
  ] as const)('every GAME_VIEW and EVENT of a whole %s game parses (seed %i)', (mode, seed) => {
    let count = 0;
    for (const msg of serverTraffic(mode, seed)) {
      accept(msg);
      accept(JSON.parse(encodeMessage(msg as ServerMessage)));
      count++;
    }
    expect(count).toBeGreaterThan(20);
  });

  it('accepts views mid-Challenge and after the game (questions, winner, end reason)', () => {
    // Long games with ties reach the Challenge; keep playing seeds until one does.
    let sawChallenge = false;
    for (let seed = 10; seed < 60 && !sawChallenge; seed++) {
      for (const msg of serverTraffic('SOLO', seed)) {
        const m = accept(msg);
        if (m.type === 'GAME_VIEW' && m.view.challenge) sawChallenge = true;
      }
    }
    expect(sawChallenge).toBe(true);
  });

  describe('Team three-qubit view (rules.md §4)', () => {
    const team = viewFor(createGame(defaultConfig('TEAM'), mulberry32(7)).state, 'P1');
    const solo = viewFor(createGame(defaultConfig('SOLO'), mulberry32(7)).state, 'P1');
    const msg = (view: unknown) => ({ type: 'GAME_VIEW', stateVersion: 1, clocks, view });
    const clocks = { gameMs: 0, turnMs: null, logGameMs: [] };

    it('Team carries 8 amplitudes and both partners; Solo 4 and none', () => {
      expect(team.qubits).toHaveLength(8);
      expect(team.partners).toEqual({ BLUE: 'PLUS', RED: 'PLUS' });
      accept(msg(team));
      expect(solo.partners).toBeUndefined();
      accept(msg(solo));
    });

    it('rejects other amplitude counts and a Team view without partners', () => {
      reject(msg({ ...team, qubits: team.qubits.slice(0, 6) }));
      reject(msg({ ...solo, qubits: [...solo.qubits, ...solo.qubits] }));
      const { partners: _partners, ...noPartners } = team;
      reject(msg(noPartners));
      reject(msg({ ...solo, partners: team.partners }));
      reject(msg({ ...team, fogOwner: 'GREEN' }));
    });
  });

  describe('hidden data (rules.md §9, safety net for T-S-03)', () => {
    const state = createGame(defaultConfig('TEAM'), mulberry32(7)).state;
    const view = viewFor(state, 'P1');
    const clocks = { gameMs: 0, turnMs: null, logGameMs: [] };

    it('rejects a GAME_VIEW that carries the deck or the seed', () => {
      reject({ type: 'GAME_VIEW', stateVersion: 1, clocks, view: { ...view, deck: state.deck } });
      reject({ type: 'GAME_VIEW', stateVersion: 1, clocks, view: { ...view, seed: 1234 } });
      reject({
        type: 'GAME_VIEW',
        stateVersion: 1,
        clocks,
        view: { ...view, challenge: undefined, x: 1 },
      });
    });

    it('rejects a Challenge view that leaks the answer', () => {
      const challenge = {
        index: 0,
        scores: { BLUE: 0, RED: 0 },
        answered: { BLUE: false, RED: false },
        question: { id: 'q', prompt: 'p', choices: ['a', 'b'], answer: 1 },
      };
      reject({ type: 'GAME_VIEW', stateVersion: 1, clocks, view: { ...view, challenge } });
    });
  });

  describe('GAME_VIEW clocks (ui-spec §7.1 clocks, §7.5 log times)', () => {
    const state = createGame(defaultConfig('SOLO'), mulberry32(1)).state;
    const base = gameView(state, 'P1');

    it('accepts a running turn and a turn with no timer', () => {
      accept(base);
      accept({ ...base, clocks: { ...base.clocks, turnMs: null } });
    });

    it('rejects a view without clocks, negative times or extra fields', () => {
      const noClocks: Partial<typeof base> = { ...base };
      delete noClocks.clocks;
      reject(noClocks);
      reject({ ...base, clocks: { ...base.clocks, gameMs: -1 } });
      reject({ ...base, clocks: { ...base.clocks, logGameMs: [-5] } });
      reject({ ...base, clocks: { ...base.clocks, seed: 1 } });
    });
  });

  it('requires stateVersion on GAME_VIEW, EVENT and ROOM_STATE', () => {
    const state = createGame(defaultConfig('SOLO'), mulberry32(1)).state;
    reject({ type: 'GAME_VIEW', view: viewFor(state, 'P1') });
    reject({ type: 'EVENT', events: [{ type: 'TIME_UP' }] });
    reject({ type: 'GAME_VIEW', stateVersion: -1, view: viewFor(state, 'P1') });
  });

  const room = {
    code: 'QX7-42',
    name: 'Room A',
    mode: 'TEAM' as const,
    visibility: 'PUBLIC' as const,
    status: 'WAITING' as const,
    settings: { ...defaultConfig('TEAM') },
    seats: {
      P1: { name: 'Ann', ready: true, connected: true, bot: false, host: true },
      P2: null,
      P3: { name: 'Bot 1', ready: true, connected: true, bot: true, host: false },
      P4: { name: 'Cy', ready: false, connected: false, bot: false, host: false },
    },
    spectators: 2,
    botLevel: 'EASY' as const,
  };

  it.each<[string, ServerMessage]>([
    ['WELCOME', { type: 'WELCOME', protocolVersion: PROTOCOL_VERSION, token: 'a'.repeat(32) }],
    ['ROOM_STATE', { type: 'ROOM_STATE', stateVersion: 3, room, you: { seat: 'P1', host: true } }],
    [
      'ROOM_STATE (spectator)',
      { type: 'ROOM_STATE', stateVersion: 3, room, you: { seat: 'SPECTATOR', host: false } },
    ],
    ['CHAT', { type: 'CHAT', from: 'P2', name: 'Bo', text: 'measure now', at: 1_700_000_000_000 }],
    ['EMOTE', { type: 'EMOTE', from: 'P2', emote: 'NICE', at: 1_700_000_000_000 }],
    ['ERROR (engine code)', { type: 'ERROR', code: 'NOT_YOUR_TURN', message: "it is P3's turn" }],
    ['ERROR (protocol code)', { type: 'ERROR', code: 'ROOM_NOT_FOUND', message: 'no such room' }],
    ['PONG', { type: 'PONG', t: 123 }],
    [
      'ROOM_LIST',
      {
        type: 'ROOM_LIST',
        rooms: [
          {
            code: 'QX7-42',
            name: 'Room A',
            mode: 'TEAM',
            status: 'WAITING',
            players: 3,
            seats: 4,
            spectators: 0,
            settings: { ...defaultConfig('TEAM') },
          },
        ],
      },
    ],
    ['ROOM_LIST (empty)', { type: 'ROOM_LIST', rooms: [] }],
    [
      'SIGNED_IN',
      { type: 'SIGNED_IN', account: { name: 'Ann' }, authToken: 'v1.1.1800000000000.abcdefgh' },
    ],
    ['SIGNED_OUT', { type: 'SIGNED_OUT' }],
    ['ERROR (account code)', { type: 'ERROR', code: 'NAME_TAKEN', message: 'taken' }],
    [
      'LEADERBOARD',
      {
        type: 'LEADERBOARD',
        mode: 'SOLO',
        rows: [{ rank: 1, name: 'Ann', rating: 1016, games: 1, wins: 1, draws: 0 }],
      },
    ],
    [
      'PROFILE',
      {
        type: 'PROFILE',
        name: 'Ann',
        stats: {
          SOLO: { rating: 1016, games: 1, wins: 1, draws: 0 },
          TEAM: { rating: 1000, games: 0, wins: 0, draws: 0 },
        },
        history: [
          {
            matchId: 7,
            mode: 'SOLO',
            endedAt: 1_800_000_000_000,
            seat: 'P1',
            side: 'BLUE',
            winner: 'BLUE',
            endReason: 'TARGET',
            blueScore: 7,
            redScore: 3,
            rated: true,
            ratingBefore: 1000,
            ratingAfter: 1016,
            players: [
              { seat: 'P1', side: 'BLUE', name: 'Ann' },
              { seat: 'P2', side: 'RED', name: 'Bob' },
            ],
          },
        ],
      },
    ],
    ['RATING_CHANGE', { type: 'RATING_CHANGE', mode: 'TEAM', before: 1000, after: 984 }],
  ])('accepts a valid %s', (_, msg) => {
    expect(accept(msg)).toEqual(msg);
  });

  it('an account message never carries a password or its hash', () => {
    reject({
      type: 'SIGNED_IN',
      account: { name: 'Ann', passwordHash: 'x' },
      authToken: 'abcdefgh',
    });
    reject({
      type: 'LEADERBOARD',
      mode: 'SOLO',
      rows: [{ rank: 1, name: 'Ann', rating: 1, games: 1, wins: 1, draws: 0, userId: 3 }],
    });
  });

  it('rejects malformed server messages', () => {
    reject({ type: 'ERROR', code: 'SOMETHING_ELSE', message: 'x' });
    reject({ type: 'WELCOME', protocolVersion: PROTOCOL_VERSION, token: 'short' });
    reject({
      type: 'ROOM_STATE',
      stateVersion: 1,
      room: { ...room, seats: { P5: null } },
      you: { seat: null, host: false },
    });
    reject({ type: 'CHAT', from: 'P1', name: 'a', text: 'x'.repeat(201), at: 1 });
    // A room summary never says who sits where or carries a token.
    reject({ type: 'ROOM_LIST', rooms: [{ ...room, players: 1, seats: 2 }] });
    reject('{"type":');
  });
});
