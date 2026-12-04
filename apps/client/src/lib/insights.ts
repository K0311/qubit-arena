import { sideOf, type GameEvent, type Mode, type PlayerId } from '@qa/engine';

export type InsightId =
  | 'ENTANGLE'
  | 'FOG_MEASURE'
  | 'CNOT_UNDO'
  | 'COLLAPSE'
  | 'SUPERPOSITION'
  | 'FAILED_PUNT'
  | 'HIDDEN_PHASE'
  | 'TRY_CNOT';

export type Insight = {
  id: InsightId;
  icon: string;
  title: string;
  text: string;
  /** How often it happened; 0 for a tip. */
  count: number;
};

/** Most important first: the ideas that only quantum mechanics has come before the gates. */
const ORDER: readonly InsightId[] = [
  'ENTANGLE',
  'FOG_MEASURE',
  'CNOT_UNDO',
  'COLLAPSE',
  'SUPERPOSITION',
  'FAILED_PUNT',
  'HIDDEN_PHASE',
];

const MAX = 3;

const times = (n: number) => `${n} time${n === 1 ? '' : 's'}`;

/**
 * "What this game taught you" for the result screen (ui-spec §10). Every line is counted from the
 * public event log, so it is true for this game and reveals nothing hidden (rules.md §9).
 *
 * The fog is shared by everyone, so entering it counts whoever played the CNOT. The other moments
 * are card choices, so a player sees their own team's (a spectator sees everyone's).
 */
export function gameInsights(
  log: readonly GameEvent[],
  mode: Mode,
  viewer: PlayerId | 'SPECTATOR',
): Insight[] {
  const side = viewer === 'SPECTATOR' ? null : sideOf(mode, viewer);
  const ours = (p: PlayerId) => side === null || sideOf(mode, p) === side;

  let entangle = 0;
  let fogMeasure = 0;
  let cnotUndo = 0;
  const collapsed = { ZERO: 0, ONE: 0 };
  let superposition = 0;
  let failedPunt = 0;
  let hiddenPhase = 0;

  for (const e of log) {
    if (e.type !== 'CARD_PLAYED') continue;
    const { from, to } = e;
    const kind = e.card.kind;
    if (kind === 'CNOT' && from !== 'FOG' && to === 'FOG') entangle++;
    if (!ours(e.player)) continue;
    if (kind === 'MEASURE') {
      if (from === 'FOG') fogMeasure++;
      else if (from === 'ZERO' || from === 'ONE') failedPunt++;
      else if (to === 'ZERO' || to === 'ONE') collapsed[to]++;
    } else if (kind === 'CNOT' && from === 'FOG' && to !== 'FOG') {
      cnotUndo++;
    } else if (kind === 'H' && (from === 'ZERO' || from === 'ONE')) {
      superposition++;
    } else if (
      (kind === 'Z' || kind === 'S') &&
      from === to &&
      (from === 'ZERO' || from === 'ONE')
    ) {
      hiddenPhase++;
    }
  }

  const found: Partial<Record<InsightId, Insight>> = {};
  if (entangle > 0) {
    found.ENTANGLE = {
      id: 'ENTANGLE',
      icon: '🌫️',
      title: 'Entanglement',
      count: entangle,
      text: `CNOT sent the ball into the fog ${times(entangle)}. The football and the partner qubit were entangled: neither had a state of its own, so the ball had no square to stand on.`,
    };
  }
  if (fogMeasure > 0) {
    found.FOG_MEASURE = {
      id: 'FOG_MEASURE',
      icon: '🔗',
      title: 'One measurement, two qubits',
      count: fogMeasure,
      text: `You measured the ball in the fog ${times(fogMeasure)}. Both qubits collapsed at once: the ball's result fixed the partner's value in the same instant. That link is what entanglement means.`,
    };
  }
  if (cnotUndo > 0) {
    found.CNOT_UNDO = {
      id: 'CNOT_UNDO',
      icon: '↩️',
      title: 'CNOT undoes itself',
      count: cnotUndo,
      text: `You brought the ball out of the fog with a second CNOT ${times(cnotUndo)}. CNOT is its own inverse (two in a row cancel out), so it can untangle the qubits as well as tangle them.`,
    };
  }
  const sup = collapsed.ZERO + collapsed.ONE;
  if (sup > 0) {
    found.COLLAPSE = {
      id: 'COLLAPSE',
      icon: '🎲',
      title: 'Measurement picks one answer',
      count: sup,
      text: `You measured a superposition ${times(sup)}: it landed on |0⟩ ${times(collapsed.ZERO)} and |1⟩ ${times(collapsed.ONE)}. Each result was 50 / 50; measuring chooses one and the superposition is gone.`,
    };
  }
  if (superposition > 0) {
    found.SUPERPOSITION = {
      id: 'SUPERPOSITION',
      icon: '🌗',
      title: 'Superposition',
      count: superposition,
      text: `You played H on |0⟩ or |1⟩ ${times(superposition)}. H turns a definite bit into an equal mix of |0⟩ and |1⟩ (|+⟩ or |−⟩), which only a measurement can settle.`,
    };
  }
  if (failedPunt > 0) {
    found.FAILED_PUNT = {
      id: 'FAILED_PUNT',
      icon: '🧱',
      title: 'Nothing to measure',
      count: failedPunt,
      text: `You measured |0⟩ or |1⟩ ${times(failedPunt)}: a failed punt. The answer was already certain, so measuring could not move the ball.`,
    };
  }
  if (hiddenPhase > 0) {
    found.HIDDEN_PHASE = {
      id: 'HIDDEN_PHASE',
      icon: '🌀',
      title: 'A phase you cannot see',
      count: hiddenPhase,
      text: `You played Z or S on |0⟩ or |1⟩ ${times(hiddenPhase)} and the ball stayed put. The gate still worked: it only changed a phase, which you cannot see on |0⟩ or |1⟩. On |+⟩ or |−⟩ the same gate moves the ball.`,
    };
  }

  const out = ORDER.flatMap((id) => (found[id] ? [found[id]] : [])).slice(0, MAX);
  if (out.length > 0) return out;
  return [
    {
      id: 'TRY_CNOT',
      icon: '💡',
      title: 'Try this next game',
      count: 0,
      text: 'Play CNOT to entangle the ball with the partner qubit and watch it vanish into the fog. Then bring it back with Measure or a second CNOT.',
    },
  ];
}
