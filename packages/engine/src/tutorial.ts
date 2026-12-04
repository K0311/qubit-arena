import { CARD_KINDS, deal } from './deck';
import { defaultConfig } from './game';
import type { Step } from './outcome';
import { kickoffState, type KickoffPosition } from './quantum';
import type { Card, CardKind, DeckCounts, GameConfig, GameState } from './types';

/**
 * One tutorial lesson (rules.md §11): where the ball starts and the cards the learner plays, in
 * order. The deck is fixed so every lesson always works (ui-spec §11: an implementation detail,
 * not a game rule). Where the ball goes is never written here: the engine computes it.
 */
export type TutorialLesson = {
  readonly id: number;
  readonly kickoff: KickoffPosition;
  readonly script: readonly CardKind[];
};

export const TUTORIAL_LESSONS: readonly TutorialLesson[] = [
  // 1. The six states and the board.
  { id: 1, kickoff: 'ZERO', script: ['X', 'H', 'S'] },
  // 2. Basic gates: X, Z, H, then S, √X, Y, I.
  { id: 2, kickoff: 'ZERO', script: ['X', 'Z', 'H', 'S', 'SX', 'Y', 'I'] },
  // 3. Measurement and the failed punt.
  { id: 3, kickoff: 'ZERO', script: ['MEASURE', 'SX', 'MEASURE'] },
  // 4. Touchdowns, and why pushing into the other end zone does not score.
  { id: 4, kickoff: 'ONE', script: ['H', 'Z'] },
  // 5. CNOT and the fog: in, out by a second CNOT, in again, out by Measure (ui-spec §11).
  { id: 5, kickoff: 'ZERO', script: ['CNOT', 'CNOT', 'CNOT', 'MEASURE'] },
];

export function tutorialLesson(id: number): TutorialLesson {
  const lesson = TUTORIAL_LESSONS.find((l) => l.id === id);
  if (!lesson) throw new Error(`no tutorial lesson ${id}`);
  return lesson;
}

/** Spare I cards after the script, so a lesson never ends because the deck ran out. */
const SPARE = 6;

/**
 * Deck in dealing order. Solo deals P1, P2, P1, P2, … and then each player draws one card after
 * each play, P1 first; so interleaving the learner's cards with the bot's keeps every scripted
 * card arriving in time. The bot (P2) gets only I, so it never moves the ball.
 */
function lessonDeck(lesson: TutorialLesson, handSize: number): Card[] {
  const learner = [...lesson.script, ...Array<CardKind>(handSize + SPARE).fill('I')];
  const kinds = learner.flatMap((k): CardKind[] => [k, 'I']);
  return kinds.map((kind, i) => ({ id: i + 1, kind }));
}

const countsOf = (cards: readonly Card[]): DeckCounts => {
  const counts = Object.fromEntries(CARD_KINDS.map((k) => [k, 0])) as Record<CardKind, number>;
  for (const c of cards) counts[c.kind]++;
  return counts;
};

/**
 * A Solo game set up for one lesson: the learner (P1, Blue) plays first, the ball starts at the
 * lesson's square and the partner at |+⟩. No opening roll and no shuffle. `base` carries the
 * room's clocks; the deck counts always come from the lesson deck.
 */
export function createTutorialGame(id: number, base: GameConfig = defaultConfig('SOLO')): Step {
  const lesson = tutorialLesson(id);
  const cards = lessonDeck(lesson, base.handSize);
  const config: GameConfig = { ...base, mode: 'SOLO', deckCounts: countsOf(cards) };
  const { hands, deck } = deal(cards, ['P1', 'P2'], config.handSize);
  const event = { type: 'KICKOFF', ball: lesson.kickoff } as const;
  const state: GameState = {
    config,
    phase: 'PLAYING',
    qubits: kickoffState(lesson.kickoff),
    hands,
    deck,
    discard: [],
    turn: 'P1',
    score: { BLUE: 0, RED: 0 },
    timeUp: false,
    log: [event],
    version: 0,
  };
  return { state, events: [event] };
}
