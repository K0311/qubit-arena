import { describe, expect, it } from 'vitest';
import { kickoffState } from '@qa/engine';
import { GameServer } from '../src/game-server';
import { LIMITS } from '../src/rate-limit';
import { ManualScheduler } from '../src/scheduler';
import { MemClient, NO_LIMITS } from './mem-client';

function botGame(limits = NO_LIMITS) {
  const clock = new ManualScheduler();
  const server = new GameServer({ scheduler: clock, limits, botThinkMs: 1_000 });
  const me = new MemClient(server);
  me.say({ type: 'BOT_GAME', mode: 'SOLO', playerName: 'Ann', level: 'EASY' });
  const code = me.latest('ROOM_STATE').room.code;
  return { clock, server, me, code, room: () => server.room(code)! };
}

const emotes = (c: MemClient) => c.msgs.filter((m) => m.type === 'EMOTE');

describe('quick emotes (rules.md §9: a fixed set, seen by everyone in the room)', () => {
  it('a player’s emote reaches every player and spectator, with the sender’s seat', () => {
    const { server, me, code } = botGame();
    const watcher = new MemClient(server);
    watcher.say({ type: 'JOIN_ROOM', code, role: 'SPECTATOR', playerName: 'Eve' });
    me.say({ type: 'EMOTE', emote: 'WOW' });
    expect(emotes(me).at(-1)).toMatchObject({ type: 'EMOTE', from: 'P1', emote: 'WOW' });
    expect(emotes(watcher).at(-1)).toMatchObject({ from: 'P1', emote: 'WOW' });
  });

  it('spectators and people outside a room cannot send emotes', () => {
    const { server, me, code } = botGame();
    const watcher = new MemClient(server);
    watcher.say({ type: 'JOIN_ROOM', code, role: 'SPECTATOR', playerName: 'Eve' });
    const before = emotes(me).length;
    watcher.say({ type: 'EMOTE', emote: 'GG' });
    expect(watcher.latest('ERROR').code).toBe('NOT_SEATED');
    const outsider = new MemClient(server);
    outsider.say({ type: 'EMOTE', emote: 'GG' });
    expect(outsider.latest('ERROR').code).toBe('NOT_SEATED');
    expect(emotes(me)).toHaveLength(before);
  });

  it('shares the chat rate limit, so emotes cannot flood the room', () => {
    const { me } = botGame(LIMITS);
    const before = emotes(me).length;
    for (let i = 0; i < 20; i++) me.say({ type: 'EMOTE', emote: 'HELLO' });
    expect(emotes(me).length - before).toBe(LIMITS.chat.capacity);
    expect(me.latest('ERROR').code).toBe('RATE_LIMITED');
  });

  it('a Bot Arena bot says hello at the start and GG when the game ends', () => {
    const { clock, me, room } = botGame();
    clock.advance(2_000);
    expect(emotes(me)).toEqual([expect.objectContaining({ from: 'P2', emote: 'HELLO' })]);

    // One card from the win: Blue has 6 of 7 and H moves |0⟩ into Blue's end zone |+⟩.
    const r = room();
    const state = r.state!;
    const h = { id: 999, kind: 'H' as const };
    r.state = {
      ...state,
      turn: 'P1',
      qubits: kickoffState('ZERO'),
      score: { BLUE: state.config.targetScore - 1, RED: 0 },
      hands: { ...state.hands, P1: [h, ...(state.hands.P1 ?? []).slice(1)] },
    };
    me.say({ type: 'PLAY_CARD', cardId: 999 });
    expect(r.state.phase).toBe('FINISHED');
    clock.advance(2_000);
    expect(emotes(me).at(-1)).toMatchObject({ from: 'P2', emote: 'GG' });
  });

  it('tutorial bots stay quiet, so nothing talks over the coach', () => {
    const clock = new ManualScheduler();
    const server = new GameServer({ scheduler: clock, limits: NO_LIMITS, botThinkMs: 1_000 });
    const me = new MemClient(server);
    me.say({ type: 'TUTORIAL', lesson: 1, playerName: 'Ann' });
    clock.advance(5_000);
    expect(emotes(me)).toEqual([]);
  });
});
