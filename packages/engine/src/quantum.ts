import { abs2, add, c, conj, mul, scale, TOLERANCE, type Complex } from './complex';
import {
  applyToVector,
  identity,
  kron,
  kronVector,
  matAdd,
  type Matrix,
  type Vector,
} from './matrix';
import { GATES, type SingleGate } from './gates';
import {
  POSITION_AMPLITUDES,
  positionOfBloch,
  type BallPosition,
  type BlochVector,
  type Position,
} from './states';
import type { Rng } from './rng';
import type { Mode, Side } from './types';

/**
 * The qubit register (rules.md §4.1). The football is always the lowest bit of the basis index.
 * Solo: 4 amplitudes |p f⟩, index = 2·p + f. Team: 8 amplitudes |b r f⟩, index = 4·b + 2·r + f
 * (b = Blue partner, r = Red partner).
 */
export type QubitState = Vector;
/** Kept for the Solo-era name; every state is a QubitState. */
export type TwoQubitState = QubitState;
export type Qubit = 'PARTNER' | 'FOOTBALL' | 'BLUE_PARTNER' | 'RED_PARTNER';
export type KickoffPosition = Extract<Position, 'ZERO' | 'ONE'>;
export type FogOwner = Side | 'BOTH';

const FOOTBALL_BIT = 0;
const isTeam = (s: QubitState): boolean => s.length === 8;

/** Bit of a qubit in the basis index; throws for a qubit the state does not have. */
function bitOf(state: QubitState, qubit: Qubit): number {
  if (qubit === 'FOOTBALL') return FOOTBALL_BIT;
  const team = isTeam(state);
  if (qubit === 'PARTNER' && !team) return 1;
  if (qubit === 'RED_PARTNER' && team) return 1;
  if (qubit === 'BLUE_PARTNER' && team) return 2;
  throw new Error(`no ${qubit} in a ${state.length}-amplitude state`);
}

const qubitCount = (s: QubitState): number => Math.log2(s.length);

export function productState(partner: Position, football: Position): QubitState {
  return kronVector(POSITION_AMPLITUDES[partner], POSITION_AMPLITUDES[football]);
}

/** Team register |b⟩ ⊗ |r⟩ ⊗ |f⟩. */
export function teamState(blue: Position, red: Position, football: Position): QubitState {
  return kronVector(POSITION_AMPLITUDES[blue], productState(red, football));
}

/** State at every kickoff: every partner reset to |+⟩ (rules.md §4.2), ball at ZERO or ONE. */
export function kickoffState(ball: KickoffPosition, mode: Mode = 'SOLO'): QubitState {
  return mode === 'TEAM' ? teamState('PLUS', 'PLUS', ball) : productState('PLUS', ball);
}

/** Kronecker product of one 2×2 operator per qubit, most significant bit first. */
const kronAll = (ops: readonly Matrix[]): Matrix => ops.reduce((acc, m) => kron(acc, m));

const P0: Matrix = [
  [c(1), c(0)],
  [c(0), c(0)],
];
const P1: Matrix = [
  [c(0), c(0)],
  [c(0), c(1)],
];

/** One operator per qubit (MSB first): `op` on the bits in `at`, identity elsewhere. */
const place = (n: number, at: ReadonlyMap<number, Matrix>): Matrix[] =>
  Array.from({ length: n }, (_, i) => at.get(n - 1 - i) ?? identity(2));

/**
 * CNOT on an n-qubit register with control `control` (a partner bit) and target the football:
 * |0⟩⟨0|_c ⊗ I + |1⟩⟨1|_c ⊗ X_f, built from the matrices (rules.md §4.1), never by hand.
 */
export function cnotMatrix(qubits: number, control: number): Matrix {
  const off = place(qubits, new Map([[control, P0]]));
  const on = place(
    qubits,
    new Map([
      [control, P1],
      [FOOTBALL_BIT, GATES.X],
    ]),
  );
  return matAdd(kronAll(off), kronAll(on));
}

// Built once per register size: Solo (2 qubits) and Team (3).
const singleCache = new Map<string, Matrix>();
function onFootball(qubits: number, gate: SingleGate): Matrix {
  const key = `${qubits}:${gate}`;
  let m = singleCache.get(key);
  if (!m) {
    m = kron(identity(2 ** (qubits - 1)), GATES[gate]);
    singleCache.set(key, m);
  }
  return m;
}
const cnotCache = new Map<string, Matrix>();
function cnotFor(qubits: number, control: number): Matrix {
  const key = `${qubits}:${control}`;
  let m = cnotCache.get(key);
  if (!m) {
    m = cnotMatrix(qubits, control);
    cnotCache.set(key, m);
  }
  return m;
}

/** A card on the football: I ⊗ G in Solo, I ⊗ I ⊗ G in Team. */
export function applySingleGate(state: QubitState, gate: SingleGate): QubitState {
  return applyToVector(onFootball(qubitCount(state), gate), state);
}

/**
 * CNOT with the football as target (rules.md §3.4). Solo: control = the partner. Team: control =
 * the partner of the side that plays the card, so `side` is required there.
 */
export function applyCnot(state: QubitState, side?: Side): QubitState {
  if (isTeam(state) && !side) throw new Error('Team CNOT needs the side that plays it');
  const control = isTeam(state)
    ? bitOf(state, side === 'BLUE' ? 'BLUE_PARTNER' : 'RED_PARTNER')
    : bitOf(state, 'PARTNER');
  return applyToVector(cnotFor(qubitCount(state), control), state);
}

export function norm(state: QubitState): number {
  return Math.sqrt(state.reduce((sum, a) => sum + abs2(a), 0));
}

export type MeasureResult = {
  readonly state: QubitState;
  readonly outcome: KickoffPosition;
};

/**
 * Projective z-measurement of the football with the Born rule, then renormalise
 * (rules.md §3.3, §4.4). The partners collapse through the correlation automatically.
 */
export function measureFootball(state: QubitState, rng: Rng): MeasureResult {
  const p0 = state.reduce((sum, a, i) => (i % 2 === 0 ? sum + abs2(a) : sum), 0);
  const f = rng.next() < p0 ? 0 : 1;
  const pOutcome = f === 0 ? p0 : 1 - p0;
  const k = 1 / Math.sqrt(pOutcome);
  const next = state.map((a, i) => (i % 2 === f ? scale(a, k) : c(0)));
  return { state: next, outcome: f === 0 ? 'ZERO' : 'ONE' };
}

const ZERO_C: Complex = c(0);

/** Reduced Bloch vector of one qubit, from its 2×2 reduced density matrix. */
export function reducedBloch(state: QubitState, qubit: Qubit): BlochVector {
  // ρ[a][b] = Σ over the other bits of ψ(bit = a) · conj ψ(bit = b)
  const mask = 1 << bitOf(state, qubit);
  let r00 = 0;
  let r11 = 0;
  let r01 = ZERO_C;
  state.forEach((a, i) => {
    if (i & mask) {
      r11 += abs2(a);
    } else {
      r00 += abs2(a);
      r01 = add(r01, mul(a, conj(state[i | mask] ?? ZERO_C)));
    }
  });
  return [2 * r01.re, -2 * r01.im, r00 - r11];
}

export function blochLength(v: BlochVector): number {
  return Math.hypot(...v);
}

/**
 * Length ≈ 1 → a position; ≈ 0 → FOG (rules.md §4.3). Anything else would break the
 * Clifford invariant (rules.md §4.1), so it throws instead of guessing.
 */
export function qubitPosition(state: QubitState, qubit: Qubit): BallPosition {
  const v = reducedBloch(state, qubit);
  const len = blochLength(v);
  if (len <= TOLERANCE) return 'FOG';
  const pos = Math.abs(len - 1) <= TOLERANCE ? positionOfBloch(v) : null;
  if (pos === null) {
    throw new Error(`Clifford invariant broken: ${qubit} Bloch vector (${v.join(', ')})`);
  }
  return pos;
}

export const ballPosition = (state: QubitState): BallPosition => qubitPosition(state, 'FOOTBALL');

/** Solo's only partner. Team has two: use partnerPositions. */
export const partnerPosition = (state: QubitState): BallPosition => qubitPosition(state, 'PARTNER');

/** Team: where each side's partner is (FOG = entangled). */
export function partnerPositions(state: QubitState): Readonly<Record<Side, BallPosition>> {
  return {
    BLUE: qubitPosition(state, 'BLUE_PARTNER'),
    RED: qubitPosition(state, 'RED_PARTNER'),
  };
}

/**
 * Team: whose partners are entangled with the ball while it is in the fog (rules.md §4.4),
 * read from the partners' reduced Bloch vectors. Null outside the fog and in Solo.
 */
export function fogOwner(state: QubitState): FogOwner | null {
  if (!isTeam(state) || ballPosition(state) !== 'FOG') return null;
  const p = partnerPositions(state);
  const blue = p.BLUE === 'FOG';
  const red = p.RED === 'FOG';
  return blue && red ? 'BOTH' : blue ? 'BLUE' : red ? 'RED' : null;
}

/** The partner that `side`'s CNOT uses: Solo's only partner, or that side's partner in Team. */
export function sidePartnerPosition(state: QubitState, side: Side): BallPosition {
  if (!isTeam(state)) return partnerPosition(state);
  return qubitPosition(state, side === 'BLUE' ? 'BLUE_PARTNER' : 'RED_PARTNER');
}

/** Reduced Bloch vectors of the partners: [Solo partner or Blue partner, Red partner or null]. */
export function partnerBlochs(state: QubitState): readonly [BlochVector, BlochVector | null] {
  return isTeam(state)
    ? [reducedBloch(state, 'BLUE_PARTNER'), reducedBloch(state, 'RED_PARTNER')]
    : [reducedBloch(state, 'PARTNER'), null];
}
