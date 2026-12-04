import { describe, expect, it } from 'vitest';
import type { CardKind, GameEvent, PlayerId, Position } from '@qa/engine';
import { gameInsights } from './insights';

type Spot = Position | 'FOG';
let id = 1;
const card = (player: PlayerId, kind: CardKind, from: Spot, to: Spot): GameEvent => ({
  type: 'CARD_PLAYED',
  player,
  card: { id: id++, kind },
  from,
  to,
  byTimeout: false,
});

const ids = (log: GameEvent[], viewer: PlayerId | 'SPECTATOR' = 'P1') =>
  gameInsights(log, 'SOLO', viewer).map((i) => i.id);

describe('post-game insights: what this game taught, from the log only', () => {
  it('entering the fog with CNOT explains entanglement, with the count', () => {
    const log = [
      card('P1', 'CNOT', 'ZERO', 'FOG'),
      card('P2', 'CNOT', 'FOG', 'ZERO'),
      card('P1', 'CNOT', 'ZERO', 'FOG'),
    ];
    const [first] = gameInsights(log, 'SOLO', 'P1');
    expect(first).toMatchObject({ id: 'ENTANGLE', count: 2 });
    expect(first!.text).toContain('2 times');
    expect(first!.text).toMatch(/entangle/i);
  });

  it('a second CNOT right after the first undoes it', () => {
    const log = [card('P2', 'CNOT', 'ZERO', 'FOG'), card('P1', 'CNOT', 'FOG', 'ZERO')];
    expect(ids(log)).toContain('CNOT_UNDO');
  });

  it('measuring in the fog collapses both qubits at once', () => {
    const log = [card('P2', 'CNOT', 'ONE', 'FOG'), card('P1', 'MEASURE', 'FOG', 'ZERO')];
    expect(ids(log)).toContain('FOG_MEASURE');
  });

  it('measuring a superposition reports the outcomes; on |0⟩ or |1⟩ it is a failed punt', () => {
    const log = [
      card('P1', 'MEASURE', 'PLUS', 'ONE'),
      card('P1', 'MEASURE', 'MINUS_I', 'ZERO'),
      card('P1', 'MEASURE', 'ONE', 'ONE'),
    ];
    const all = gameInsights(log, 'SOLO', 'P1');
    const collapse = all.find((i) => i.id === 'COLLAPSE')!;
    expect(collapse.count).toBe(2);
    expect(collapse.text).toContain('|0⟩ 1');
    expect(collapse.text).toContain('|1⟩ 1');
    expect(all.map((i) => i.id)).toContain('FAILED_PUNT');
  });

  it('a phase gate that leaves |0⟩ or |1⟩ in place shows the hidden phase', () => {
    const log = [card('P1', 'Z', 'ONE', 'ONE'), card('P1', 'S', 'ZERO', 'ZERO')];
    expect(ids(log)).toEqual(['HIDDEN_PHASE']);
  });

  it('H turning |0⟩ or |1⟩ into a superposition', () => {
    const log = [card('P1', 'H', 'ZERO', 'PLUS'), card('P1', 'H', 'ONE', 'MINUS')];
    expect(gameInsights(log, 'SOLO', 'P1')[0]).toMatchObject({ id: 'SUPERPOSITION', count: 2 });
  });

  it('a player sees their own team’s moments; a spectator sees the whole game', () => {
    const log = [card('P2', 'CNOT', 'ZERO', 'FOG'), card('P1', 'H', 'ZERO', 'PLUS')];
    // P2's CNOT entangled the ball for everyone, so it still counts for P1: it happened in their
    // game. Card choices (H here) are per team.
    expect(ids(log, 'P1')).toEqual(['ENTANGLE', 'SUPERPOSITION']);
    expect(ids(log, 'P2')).toEqual(['ENTANGLE']);
    expect(ids(log, 'SPECTATOR')).toEqual(['ENTANGLE', 'SUPERPOSITION']);
  });

  it('in Team mode your teammate’s cards are your team’s', () => {
    const log = [card('P2', 'H', 'ZERO', 'PLUS')];
    // TEAM: P1 and P2 are both Blue.
    expect(gameInsights(log, 'TEAM', 'P1').map((i) => i.id)).toEqual(['SUPERPOSITION']);
    expect(gameInsights(log, 'TEAM', 'P3').map((i) => i.id)).toEqual(['TRY_CNOT']);
  });

  it('shows at most three, most important first', () => {
    const log = [
      card('P1', 'H', 'ZERO', 'PLUS'),
      card('P1', 'Z', 'ONE', 'ONE'),
      card('P1', 'MEASURE', 'ONE', 'ONE'),
      card('P1', 'MEASURE', 'PLUS', 'ZERO'),
      card('P1', 'CNOT', 'ZERO', 'FOG'),
      card('P1', 'MEASURE', 'FOG', 'ONE'),
    ];
    expect(ids(log)).toEqual(['ENTANGLE', 'FOG_MEASURE', 'COLLAPSE']);
  });

  it('a game with nothing to point at gives a tip to try next time', () => {
    const log = [card('P1', 'I', 'ZERO', 'ZERO')];
    expect(ids(log)).toEqual(['TRY_CNOT']);
  });
});
