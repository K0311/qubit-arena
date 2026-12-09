import { describe, expect, it, vi } from 'vitest';
import { kickoffState, type PlayerId } from '@qa/engine';
import { Accounts } from '../src/accounts/accounts';
import { MemoryStore } from '../src/accounts/memory-store';
import { GameServer } from '../src/game-server';
import { LIMITS } from '../src/rate-limit';
import { ManualScheduler } from '../src/scheduler';
import { MemClient, NO_LIMITS } from './mem-client';

const SECRET = 'test-secret-test-secret-test-secret';
const WALL = Date.UTC(2027, 1, 1, 10);

function setup(opts: { store?: MemoryStore; limits?: typeof NO_LIMITS } = {}) {
  const clock = new ManualScheduler();
  const store = opts.store ?? new MemoryStore();
  // Cost 4 keeps bcrypt fast in tests; production uses the default (10).
  const accounts = new Accounts(store, {
    secret: SECRET,
    bcryptCost: 4,
    now: () => WALL + clock.now(),
  });
  const server = new GameServer({
    scheduler: clock,
    limits: opts.limits ?? NO_LIMITS,
    botThinkMs: 1_000,
    accounts,
    wallClock: () => WALL + clock.now(),
  });
  return { clock, store, accounts, server };
}

async function signUp(server: GameServer, name: string, password = 'password1') {
  const c = new MemClient(server);
  c.say({ type: 'REGISTER', name, password });
  await server.idle();
  return c;
}

const errorCode = (c: MemClient) => c.latest('ERROR').code;

/** Finish the room's game at once: `p` holds H and |0⟩ → |+⟩ is Blue's winning touchdown. */
function finishWithBlueWin(server: GameServer, code: string, p: PlayerId, client: MemClient) {
  const room = server.room(code)!;
  const s = room.state!;
  const h = { id: 999, kind: 'H' as const };
  room.state = {
    ...s,
    turn: p,
    qubits: kickoffState('ZERO'),
    score: { BLUE: s.config.targetScore - 1, RED: 0 },
    hands: { ...s.hands, [p]: [h, ...(s.hands[p] ?? []).slice(1)] },
  };
  client.say({ type: 'PLAY_CARD', cardId: 999 });
  expect(room.state.phase).toBe('FINISHED');
}

async function soloGame(server: GameServer, blue: MemClient, red: MemClient) {
  blue.say({
    type: 'CREATE_ROOM',
    mode: 'SOLO',
    visibility: 'PRIVATE',
    name: 'R',
    playerName: 'x',
  });
  const code = blue.latest('ROOM_STATE').room.code;
  red.say({ type: 'JOIN_ROOM', code, role: 'PLAYER', playerName: 'y' });
  blue.say({ type: 'READY', ready: true });
  red.say({ type: 'READY', ready: true });
  blue.say({ type: 'START_GAME' });
  return code;
}

describe('accounts and ranking over the game server (P-6.1)', () => {
  it('T-A-01 register signs the session in; the password is stored only as a bcrypt hash', async () => {
    const { server, store } = setup();
    const ann = await signUp(server, 'Ann', 'correct horse');
    expect(ann.latest('SIGNED_IN')).toMatchObject({ account: { name: 'Ann' } });
    const row = await store.findUserByName('ann');
    expect(row!.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(row!.passwordHash).not.toContain('correct horse');
  });

  it('T-A-01 a name taken in any letter case is refused', async () => {
    const { server } = setup();
    await signUp(server, 'Ann');
    const other = await signUp(server, 'aNN');
    expect(errorCode(other)).toBe('NAME_TAKEN');
    expect(other.msgs.some((m) => m.type === 'SIGNED_IN')).toBe(false);
  });

  it('T-A-02 login: right password signs in; a wrong password or unknown name is the same BAD_LOGIN', async () => {
    const { server } = setup();
    await signUp(server, 'Ann', 'password1');
    const c = new MemClient(server);
    c.say({ type: 'LOGIN', name: 'ann', password: 'wrong-one' });
    await server.idle();
    const wrong = c.latest('ERROR');
    c.say({ type: 'LOGIN', name: 'Nobody', password: 'password1' });
    await server.idle();
    expect(c.latest('ERROR')).toEqual(wrong);
    expect(wrong.code).toBe('BAD_LOGIN');
    c.say({ type: 'LOGIN', name: 'ANN', password: 'password1' });
    await server.idle();
    expect(c.latest('SIGNED_IN').account.name).toBe('Ann');
  });

  it('T-A-03 the auth token signs a new connection in; a changed or expired token does not', async () => {
    const { server, clock } = setup();
    const ann = await signUp(server, 'Ann');
    const token = ann.latest('SIGNED_IN').authToken;
    const tab = new MemClient(server);
    tab.say({ type: 'RESUME_LOGIN', authToken: token });
    await server.idle();
    expect(tab.latest('SIGNED_IN').account.name).toBe('Ann');

    const forged = token.replace(/\.(\d+)\./, (_, id: string) => `.${Number(id) + 1}.`);
    const bad = new MemClient(server);
    bad.say({ type: 'RESUME_LOGIN', authToken: forged });
    await server.idle();
    expect(errorCode(bad)).toBe('BAD_LOGIN');

    clock.advance(31 * 24 * 3600 * 1000);
    const late = new MemClient(server);
    late.say({ type: 'RESUME_LOGIN', authToken: token });
    await server.idle();
    expect(errorCode(late)).toBe('BAD_LOGIN');
  });

  it('T-A-04 a signed-in player always plays under the account name', async () => {
    const { server } = setup();
    const ann = await signUp(server, 'Ann');
    ann.say({
      type: 'CREATE_ROOM',
      mode: 'SOLO',
      visibility: 'PRIVATE',
      name: 'R',
      playerName: 'Bob',
    });
    expect(ann.latest('ROOM_STATE').room.seats.P1?.name).toBe('Ann');
  });

  it('T-A-05 a Solo game between two accounts is saved and rated; both get RATING_CHANGE', async () => {
    const { server, store } = setup();
    const ann = await signUp(server, 'Ann');
    const bob = await signUp(server, 'Bob');
    const code = await soloGame(server, ann, bob);
    finishWithBlueWin(server, code, 'P1', ann);
    await server.idle();
    expect(ann.latest('RATING_CHANGE')).toEqual({
      type: 'RATING_CHANGE',
      mode: 'SOLO',
      before: 1000,
      after: 1016,
    });
    expect(bob.latest('RATING_CHANGE')).toMatchObject({ before: 1000, after: 984 });

    bob.say({ type: 'GET_LEADERBOARD', mode: 'SOLO' });
    await server.idle();
    expect(bob.latest('LEADERBOARD').rows.map((r) => [r.rank, r.name, r.rating])).toEqual([
      [1, 'Ann', 1016],
      [2, 'Bob', 984],
    ]);
    const [h] = await store.history(1, 5);
    expect(h).toMatchObject({ rated: true, endReason: 'TARGET', winner: 'BLUE', seat: 'P1' });
    expect(h!.endedAt.getTime()).toBeGreaterThanOrEqual(WALL);
  });

  it('T-A-06 a Bot Arena game goes into history but is not rated', async () => {
    const { server } = setup();
    const ann = await signUp(server, 'Ann');
    ann.say({ type: 'BOT_GAME', mode: 'SOLO', playerName: 'x' });
    const code = ann.latest('ROOM_STATE').room.code;
    finishWithBlueWin(server, code, 'P1', ann);
    await server.idle();
    expect(ann.msgs.some((m) => m.type === 'RATING_CHANGE')).toBe(false);
    ann.say({ type: 'GET_PROFILE' });
    await server.idle();
    const profile = ann.latest('PROFILE');
    expect(profile.stats.SOLO).toEqual({ rating: 1000, games: 0, wins: 0, draws: 0 });
    expect(profile.history).toHaveLength(1);
    expect(profile.history[0]).toMatchObject({
      rated: false,
      players: [{ name: 'Ann' }, { name: 'Q-Bot P2' }],
    });
  });

  it('T-A-07 tutorial games and games with no account are not saved', async () => {
    const { server, store } = setup();
    const ann = await signUp(server, 'Ann');
    ann.say({ type: 'TUTORIAL', lesson: 1, playerName: 'x' });
    const code = ann.latest('ROOM_STATE').room.code;
    finishWithBlueWin(server, code, 'P1', ann);
    const guest = new MemClient(server);
    guest.say({ type: 'BOT_GAME', mode: 'SOLO', playerName: 'Guest' });
    finishWithBlueWin(server, guest.latest('ROOM_STATE').room.code, 'P1', guest);
    await server.idle();
    expect(await store.history(1, 5)).toEqual([]);
  });

  it('T-A-08 profile needs a sign-in; LOGOUT signs out', async () => {
    const { server } = setup();
    const guest = new MemClient(server);
    guest.say({ type: 'GET_PROFILE' });
    await server.idle();
    expect(errorCode(guest)).toBe('NOT_SIGNED_IN');

    const ann = await signUp(server, 'Ann');
    ann.say({ type: 'GET_PROFILE' });
    await server.idle();
    expect(ann.latest('PROFILE')).toMatchObject({ name: 'Ann', history: [] });
    ann.say({ type: 'LOGOUT' });
    expect(ann.latest('SIGNED_OUT')).toEqual({ type: 'SIGNED_OUT' });
    ann.say({ type: 'GET_PROFILE' });
    await server.idle();
    expect(errorCode(ann)).toBe('NOT_SIGNED_IN');
  });

  it('T-A-09 sign-in attempts are rate limited, so passwords cannot be guessed quickly', async () => {
    const { server } = setup({ limits: LIMITS });
    const c = new MemClient(server);
    for (let i = 0; i < LIMITS.auth.capacity + 2; i++) {
      c.say({ type: 'LOGIN', name: 'Ann', password: `guess-${i}` });
    }
    await server.idle();
    const codes = c.msgs.filter((m) => m.type === 'ERROR').map((m) => m.code);
    expect(codes.filter((x) => x === 'BAD_LOGIN')).toHaveLength(LIMITS.auth.capacity);
    expect(codes.filter((x) => x === 'RATE_LIMITED')).toHaveLength(2);
  });

  it('T-A-10 a failing database gives SERVER_ERROR and the game goes on', async () => {
    const store = new MemoryStore();
    const { server } = setup({ store });
    const ann = await signUp(server, 'Ann');
    const bob = await signUp(server, 'Bob');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    store.saveMatch = () => Promise.reject(new Error('db down'));
    store.leaderboard = () => Promise.reject(new Error('db down'));
    const code = await soloGame(server, ann, bob);
    finishWithBlueWin(server, code, 'P1', ann);
    await server.idle();
    expect(ann.msgs.some((m) => m.type === 'RATING_CHANGE')).toBe(false);
    ann.say({ type: 'GET_LEADERBOARD', mode: 'TEAM' });
    await server.idle();
    expect(errorCode(ann)).toBe('SERVER_ERROR');
    ann.say({ type: 'REMATCH' });
    expect(ann.latest('ROOM_STATE').room.status).toBe('WAITING');
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});
