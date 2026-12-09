import { describe, expect, it } from 'vitest';
import {
  MAX_CLIENT_MESSAGE_LENGTH,
  encodeMessage,
  parseClientMessage,
  type ClientMessage,
} from '../src/index';

const VALID: readonly ClientMessage[] = [
  { type: 'CREATE_ROOM', mode: 'SOLO', visibility: 'PUBLIC', name: 'Room A', playerName: 'Ann' },
  {
    type: 'CREATE_ROOM',
    mode: 'TEAM',
    visibility: 'PRIVATE',
    name: 'Lab',
    playerName: 'Bo',
    settings: { targetScore: 5, timeLimitMs: 600_000, turnTimerMs: 30_000, suddenDeath: false },
  },
  { type: 'JOIN_ROOM', code: 'QX7-42', role: 'PLAYER', playerName: 'Cy' },
  { type: 'JOIN_ROOM', code: 'QX7-42', role: 'SPECTATOR', playerName: 'Di' },
  { type: 'QUICK_MATCH', mode: 'TEAM', playerName: 'Ed' },
  { type: 'TAKE_SEAT', seat: 'P3' },
  { type: 'READY', ready: true },
  { type: 'START_GAME' },
  { type: 'PLAY_CARD', cardId: 17 },
  { type: 'CHAT', text: 'go for |+>' },
  { type: 'CHALLENGE_ANSWER', questionId: 'gate-H-ZERO', choice: 1 },
  { type: 'LEAVE' },
  { type: 'PING', t: 123 },
  { type: 'LIST_ROOMS' },
  { type: 'LIST_ROOMS', mode: 'TEAM' },
  { type: 'UPDATE_SETTINGS', settings: { targetScore: 5, suddenDeath: false } },
  { type: 'REMATCH' },
  { type: 'ADD_BOT' },
  { type: 'ADD_BOT', seat: 'P2' },
  { type: 'REMOVE_BOT', seat: 'P4' },
  { type: 'BOT_GAME', mode: 'SOLO', playerName: 'Ann' },
  { type: 'BOT_GAME', mode: 'TEAM', playerName: 'Bo' },
  { type: 'BOT_GAME', mode: 'SOLO', playerName: 'Cy', level: 'EASY' },
  { type: 'UPDATE_SETTINGS', settings: { botLevel: 'NORMAL' } },
  { type: 'TUTORIAL', lesson: 1, playerName: 'Ann' },
  { type: 'TUTORIAL', lesson: 5, playerName: 'Bo' },
  { type: 'EMOTE', emote: 'GG' },
  { type: 'EMOTE', emote: 'WOW' },
  { type: 'REGISTER', name: 'Ann', password: 'correct horse' },
  { type: 'REGISTER', name: 'นักฟิสิกส์ 01', password: '12345678' },
  { type: 'LOGIN', name: 'ann', password: 'x' },
  { type: 'RESUME_LOGIN', authToken: 'v1.1.1800000000000.abcdefghijklmnop' },
  { type: 'LOGOUT' },
  { type: 'GET_LEADERBOARD', mode: 'SOLO' },
  { type: 'GET_PROFILE' },
];

const reject = (raw: unknown) => {
  const res = parseClientMessage(raw);
  expect(res.ok, JSON.stringify(raw).slice(0, 80)).toBe(false);
  return res;
};

describe('client → server messages (architecture.md §5)', () => {
  it('covers every client message type', () => {
    // The 10 in architecture.md §5 plus READY, LIST_ROOMS, UPDATE_SETTINGS, REMATCH and the
    // Bot Arena messages ADD_BOT, REMOVE_BOT and BOT_GAME, TUTORIAL (P-5.3), EMOTE and the
    // six account messages of P-6.1.
    expect(new Set(VALID.map((m) => m.type)).size).toBe(25);
  });

  it('account names: 3–24 letters, digits, spaces, _ . -; passwords 8–72 characters', () => {
    reject({ type: 'REGISTER', name: 'Al', password: '12345678' });
    reject({ type: 'REGISTER', name: 'x'.repeat(25), password: '12345678' });
    reject({ type: 'REGISTER', name: 'Ann<script>', password: '12345678' });
    reject({ type: 'REGISTER', name: 'Ann', password: '1234567' });
    reject({ type: 'REGISTER', name: 'Ann', password: 'x'.repeat(73) });
    reject({ type: 'LOGIN', name: 'Ann', password: '' });
    reject({ type: 'GET_LEADERBOARD' });
  });

  it.each(VALID.map((m) => [m.type, m] as const))('accepts a valid %s', (_, msg) => {
    expect(parseClientMessage(msg)).toEqual({ ok: true, msg });
    // Also as the JSON text that arrives on the socket.
    expect(parseClientMessage(encodeMessage(msg))).toEqual({ ok: true, msg });
  });

  it('rejects an unknown type, including a PASS (rules.md §6: no passing)', () => {
    reject({ type: 'PASS' });
  });

  it('rejects any trusted data beyond the intent and ids (no player field)', () => {
    reject({ type: 'PLAY_CARD', cardId: 3, player: 'P2' });
    reject({ type: 'START_GAME', seed: 42 });
  });

  it('rejects missing or badly typed fields', () => {
    reject({ type: 'PLAY_CARD' });
    reject({ type: 'PLAY_CARD', cardId: 1.5 });
    reject({ type: 'PLAY_CARD', cardId: 0 });
    reject({ type: 'TAKE_SEAT', seat: 'P5' });
    reject({ type: 'CHALLENGE_ANSWER', questionId: 'q', choice: 6 });
    reject({ type: 'CHALLENGE_ANSWER', questionId: '', choice: 0 });
    reject({ type: 'JOIN_ROOM', code: 'QX7-42', role: 'REFEREE', playerName: 'x' });
    reject({ type: 'READY' });
  });

  it('limits text lengths', () => {
    reject({ type: 'CHAT', text: '' });
    reject({ type: 'CHAT', text: 'x'.repeat(201) });
    reject({ type: 'QUICK_MATCH', mode: 'SOLO', playerName: 'x'.repeat(25) });
    reject({ type: 'CREATE_ROOM', mode: 'SOLO', visibility: 'PUBLIC', name: '', playerName: 'a' });
  });

  it('checks the Bot Arena messages', () => {
    reject({ type: 'ADD_BOT', seat: 'P5' });
    reject({ type: 'REMOVE_BOT' });
    reject({ type: 'BOT_GAME', mode: 'SOLO' });
    reject({ type: 'BOT_GAME', mode: 'DUO', playerName: 'x' });
    reject({ type: 'BOT_GAME', mode: 'SOLO', playerName: 'x', level: 'HARD' });
    reject({ type: 'TUTORIAL', lesson: 0, playerName: 'x' });
    reject({ type: 'TUTORIAL', lesson: 6, playerName: 'x' });
    reject({ type: 'TUTORIAL', lesson: 1.5, playerName: 'x' });
    reject({ type: 'TUTORIAL', lesson: 2 });
    // Emotes are a fixed set, never free text: opponents see them (rules.md §9).
    reject({ type: 'EMOTE', emote: 'hello there' });
    reject({ type: 'EMOTE' });
    reject({ type: 'UPDATE_SETTINGS', settings: { botLevel: 'HARD' } });
  });

  it('REMATCH has no fields', () => {
    reject({ type: 'REMATCH', seat: 'P1' });
  });

  it('checks LIST_ROOMS and UPDATE_SETTINGS', () => {
    reject({ type: 'LIST_ROOMS', mode: 'DUO' });
    reject({ type: 'UPDATE_SETTINGS' });
    reject({ type: 'UPDATE_SETTINGS', settings: { targetScore: 0 } });
    // Mode is fixed once a room exists; seats depend on it.
    reject({ type: 'UPDATE_SETTINGS', settings: { mode: 'TEAM' } });
  });

  it('keeps room settings within bounds', () => {
    const room = {
      type: 'CREATE_ROOM',
      mode: 'SOLO',
      visibility: 'PUBLIC',
      name: 'R',
      playerName: 'a',
    };
    reject({ ...room, settings: { targetScore: 0 } });
    reject({ ...room, settings: { targetScore: 22 } });
    reject({ ...room, settings: { turnTimerMs: 5_000 } });
    reject({ ...room, settings: { timeLimitMs: 2 * 60 * 60 * 1000 } });
    reject({ ...room, settings: { handSize: 6 } });
  });

  it('needs enough cards in a custom deck to deal every seat', () => {
    const deckCounts = { H: 1, X: 1, Y: 1, Z: 1, S: 1, SX: 1, I: 1, MEASURE: 1, CNOT: 1 };
    const room = { visibility: 'PUBLIC', name: 'R', playerName: 'a', settings: { deckCounts } };
    // 9 cards deal Solo (2 × 4) but not Team (4 × 4).
    expect(parseClientMessage({ type: 'CREATE_ROOM', mode: 'SOLO', ...room }).ok).toBe(true);
    reject({ type: 'CREATE_ROOM', mode: 'TEAM', ...room });
    reject({
      type: 'CREATE_ROOM',
      mode: 'SOLO',
      ...room,
      settings: { deckCounts: { ...deckCounts, H: 21 } },
    });
  });

  it('rejects bad JSON, non-objects and oversized messages without throwing', () => {
    const res = reject('{not json');
    expect(res.ok === false && res.error).toMatch(/json/i);
    reject(42);
    reject(null);
    reject(JSON.stringify({ type: 'CHAT', text: 'x'.repeat(MAX_CLIENT_MESSAGE_LENGTH) }));
  });
});
