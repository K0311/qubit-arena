import { describe, expect, it } from 'vitest';
import { applyAction, createGame, defaultConfig } from '../src/game';
import { CNOT } from '../src/gates';
import { c } from '../src/complex';
import { kronVector, matrixApproxEqual, vectorApproxEqual } from '../src/matrix';
import {
  applyCnot,
  applySingleGate,
  ballPosition,
  blochLength,
  cnotMatrix,
  fogOwner,
  kickoffState,
  measureFootball,
  norm,
  partnerPositions,
  productState,
  reducedBloch,
  sidePartnerPosition,
  teamState,
  type QubitState,
} from '../src/quantum';
import { mulberry32 } from '../src/rng';
import { SINGLE_GATES } from '../src/gates';
import { sideOf, TURN_ORDER } from '../src/seats';
import type { Position } from '../src/states';
import type { CardKind, GameState, Side } from '../src/types';
import { checkInvariants } from '../src/invariants';
import { cards } from './helpers';
import { soloFingerprint } from './solo-fingerprint';

const TOL = 1e-9;
const FOG_ENTRY: readonly Position[] = ['ZERO', 'ONE', 'PLUS_I', 'MINUS_I'];
const start = (ball: Position) => teamState('PLUS', 'PLUS', ball);
const len = (s: QubitState, q: 'BLUE_PARTNER' | 'RED_PARTNER' | 'FOOTBALL') =>
  blochLength(reducedBloch(s, q));

describe('Team mode: three qubits (rules.md §4, T-C3)', () => {
  it('kickoff: 8 amplitudes, both partners |+⟩', () => {
    const s = kickoffState('ZERO', 'TEAM');
    expect(s).toHaveLength(8);
    expect(partnerPositions(s)).toEqual({ BLUE: 'PLUS', RED: 'PLUS' });
    expect(ballPosition(s)).toBe('ZERO');
    expect(kickoffState('ONE')).toHaveLength(4);
  });

  it('the 2-qubit CNOT built from projectors is the matrix in rules.md §4.1', () => {
    expect(matrixApproxEqual(cnotMatrix(2, 1), CNOT)).toBe(true);
  });

  it('single-qubit cards act on the football only (I ⊗ I ⊗ G)', () => {
    for (const g of SINGLE_GATES) {
      const s = applySingleGate(start('ZERO'), g);
      expect(partnerPositions(s)).toEqual({ BLUE: 'PLUS', RED: 'PLUS' });
      expect(ballPosition(s)).toBe(ballPosition(applySingleGate(kickoffState('ZERO'), g)));
    }
  });

  describe.each<[Side, Side]>([
    ['BLUE', 'RED'],
    ['RED', 'BLUE'],
  ])('%s CNOT', (side, other) => {
    it.each(FOG_ENTRY)('T-C3-01: ball %s → fog owned by this side only', (ball) => {
      const s = applyCnot(start(ball), side);
      expect(ballPosition(s)).toBe('FOG');
      expect(fogOwner(s)).toBe(side);
      expect(partnerPositions(s)[side]).toBe('FOG');
      expect(partnerPositions(s)[other]).toBe('PLUS');
      expect(Math.abs(norm(s) - 1)).toBeLessThan(TOL);
    });

    it('T-C3-02: the same CNOT twice restores the exact state', () => {
      for (const ball of ['ZERO', 'ONE', 'PLUS', 'MINUS', 'PLUS_I', 'MINUS_I'] as const) {
        const before = start(ball);
        const after = applyCnot(applyCnot(before, side), side);
        expect(vectorApproxEqual(after, before)).toBe(true);
        expect(partnerPositions(after)).toEqual({ BLUE: 'PLUS', RED: 'PLUS' });
      }
    });

    it('T-C3-05: ball |+⟩ → nothing changes; ball |−⟩ → kickback on this side only', () => {
      const plus = start('PLUS');
      expect(vectorApproxEqual(applyCnot(plus, side), plus)).toBe(true);
      const minus = applyCnot(start('MINUS'), side);
      expect(ballPosition(minus)).toBe('MINUS');
      expect(partnerPositions(minus)[side]).toBe('MINUS');
      expect(partnerPositions(minus)[other]).toBe('PLUS');
    });
  });

  it('T-C3-03: Blue, Red → fog of both; + Blue → Red only; + Red instead → Blue only', () => {
    const both = applyCnot(applyCnot(start('ZERO'), 'BLUE'), 'RED');
    expect(ballPosition(both)).toBe('FOG');
    expect(fogOwner(both)).toBe('BOTH');
    expect(len(both, 'BLUE_PARTNER')).toBeLessThan(TOL);
    expect(len(both, 'RED_PARTNER')).toBeLessThan(TOL);

    const red = applyCnot(both, 'BLUE');
    expect(ballPosition(red)).toBe('FOG');
    expect(fogOwner(red)).toBe('RED');
    expect(partnerPositions(red).BLUE).toBe('PLUS');

    const blue = applyCnot(both, 'RED');
    expect(fogOwner(blue)).toBe('BLUE');
    expect(partnerPositions(blue).RED).toBe('PLUS');
  });

  it('T-C3-04: three-way fog + Measure → |0⟩/|1⟩ about 50/50; partners stay entangled', () => {
    const both = applyCnot(applyCnot(start('ZERO'), 'BLUE'), 'RED');
    let zeros = 0;
    const runs = 4000;
    for (let seed = 1; seed <= runs; seed++) {
      const { state, outcome } = measureFootball(both, mulberry32(seed));
      if (outcome === 'ZERO') zeros++;
      expect(ballPosition(state)).toBe(outcome);
      expect(len(state, 'FOOTBALL')).toBeCloseTo(1, 9);
      expect(len(state, 'BLUE_PARTNER')).toBeLessThan(TOL);
      expect(len(state, 'RED_PARTNER')).toBeLessThan(TOL);
      expect(fogOwner(state)).toBeNull();
    }
    expect(zeros / runs).toBeGreaterThan(0.45);
    expect(zeros / runs).toBeLessThan(0.55);
  });

  it('fog owner is null outside the fog and in Solo', () => {
    expect(fogOwner(start('ZERO'))).toBeNull();
    expect(fogOwner(applyCnot(kickoffState('ZERO')))).toBeNull();
  });

  it('sidePartnerPosition: the partner a side’s CNOT uses, in both modes', () => {
    const team = applyCnot(start('MINUS'), 'RED');
    expect(sidePartnerPosition(team, 'RED')).toBe('MINUS');
    expect(sidePartnerPosition(team, 'BLUE')).toBe('PLUS');
    const solo = applyCnot(kickoffState('ZERO'));
    expect(sidePartnerPosition(solo, 'BLUE')).toBe('FOG');
    expect(sidePartnerPosition(solo, 'RED')).toBe('FOG');
  });

  it('Team CNOT needs a side', () => {
    expect(() => applyCnot(start('ZERO'))).toThrow(/side/);
  });

  it('T-C3-06: Solo games are byte-for-byte unchanged (recorded before this change)', () => {
    expect(soloFingerprint(100, 'EASY')).toBe('77e9852ef5aaf');
    expect(soloFingerprint(100, 'NORMAL')).toBe('1149473a60c208');
  });

  it('T-C3-08: Clifford invariant over random Team card sequences', () => {
    const kinds: readonly CardKind[] = [...SINGLE_GATES, 'MEASURE', 'CNOT'];
    for (let seed = 1; seed <= 1000; seed++) {
      const rng = mulberry32(seed);
      let s = kickoffState(rng.next() < 0.5 ? 'ZERO' : 'ONE', 'TEAM');
      for (let i = 0; i < 200; i++) {
        const kind = kinds[Math.floor(rng.next() * kinds.length)]!;
        const side: Side = rng.next() < 0.5 ? 'BLUE' : 'RED';
        s =
          kind === 'MEASURE'
            ? measureFootball(s, rng).state
            : kind === 'CNOT'
              ? applyCnot(s, side)
              : applySingleGate(s, kind);
        // Each throws if its qubit is neither a position nor fully mixed.
        ballPosition(s);
        partnerPositions(s);
      }
      expect(Math.abs(norm(s) - 1)).toBeLessThan(1e-6);
    }
  }, 30_000);
});

describe('Team game flow with three qubits', () => {
  const team = (seed = 1): GameState => createGame(defaultConfig('TEAM'), mulberry32(seed)).state;

  it('a Team game starts with 8 amplitudes and both partners |+⟩', () => {
    const s = team();
    expect(s.qubits).toHaveLength(8);
    expect(partnerPositions(s.qubits)).toEqual({ BLUE: 'PLUS', RED: 'PLUS' });
    expect(checkInvariants(s)).toEqual([]);
  });

  it.each(['P1', 'P2', 'P3', 'P4'] as const)(
    'CNOT played by %s uses its own side’s partner',
    (player) => {
      const base = team();
      const s: GameState = {
        ...base,
        turn: player,
        qubits: teamState('PLUS', 'PLUS', 'ZERO'),
        hands: { ...base.hands, [player]: cards('CNOT', 'I', 'I', 'I') },
      };
      const cardId = s.hands[player]![0]!.id;
      const res = applyAction(s, { type: 'PLAY_CARD', player, cardId }, mulberry32(2));
      expect(res.error).toBeUndefined();
      expect(fogOwner(res.state.qubits)).toBe(sideOf('TEAM', player));
    },
  );

  it('a touchdown resets both partners to |+⟩', () => {
    // Blue scores at |+⟩: H from |0⟩. Red's partner was entangled before.
    const base = team();
    const blue = TURN_ORDER.TEAM.find((p) => sideOf('TEAM', p) === 'BLUE')!;
    const s: GameState = {
      ...base,
      turn: blue,
      qubits: teamState('PLUS', 'MINUS', 'ZERO'),
      hands: { ...base.hands, [blue]: cards('H', 'I', 'I', 'I') },
    };
    const cardId = s.hands[blue]![0]!.id;
    const res = applyAction(s, { type: 'PLAY_CARD', player: blue, cardId }, mulberry32(3));
    expect(res.events.some((e) => e.type === 'TOUCHDOWN')).toBe(true);
    expect(partnerPositions(res.state.qubits)).toEqual({ BLUE: 'PLUS', RED: 'PLUS' });
  });

  it('invariants report a Team partner that is neither a position nor fog', () => {
    // A Blue partner at cos·|0⟩ + sin·|1⟩ (not one of the six) can never come from the cards.
    const bad = kronVector([c(0.6), c(0.8)], productState('PLUS', 'ZERO'));
    const problems = checkInvariants({ ...team(), qubits: bad });
    expect(problems.join(' ')).toMatch(/BLUE_PARTNER/);
  });
});
