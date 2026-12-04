import { describe, expect, it } from 'vitest';
import { applyAction } from '../src/game';
import { botAction } from '../src/bot';
import { mulberry32 } from '../src/rng';
import { ballPosition, partnerPosition } from '../src/quantum';
import { createTutorialGame, TUTORIAL_LESSONS, tutorialLesson } from '../src/tutorial';
import type { BallPosition } from '../src/states';
import type { GameState } from '../src/types';

/**
 * Where the football must be after each scripted card (rules.md §11, ui-spec §11). This table is
 * the test oracle: the engine computes the moves from the matrices, never from this list.
 * 'ZERO|ONE' marks a 50/50 measurement.
 */
const EXPECTED: Record<number, readonly (BallPosition | 'ZERO|ONE')[]> = {
  1: ['ONE', 'MINUS', 'MINUS_I'],
  2: ['ONE', 'ONE', 'MINUS', 'MINUS_I', 'ONE', 'ZERO', 'ZERO'],
  3: ['ZERO', 'MINUS_I', 'ZERO|ONE'],
  4: ['MINUS', 'PLUS'],
  5: ['FOG', 'ZERO', 'FOG', 'ZERO|ONE'],
};

/** Play the lesson script as the learner (P1) with the tutorial bot (P2) answering each turn. */
function playLesson(id: number, seed: number) {
  const lesson = tutorialLesson(id);
  const rng = mulberry32(seed);
  let state: GameState = createTutorialGame(id).state;
  const after: BallPosition[] = [];
  for (const kind of lesson.script) {
    expect(state.turn).toBe('P1');
    const card = (state.hands.P1 ?? []).find((c) => c.kind === kind);
    expect(card, `lesson ${id}: ${kind} must be in the hand when it is needed`).toBeDefined();
    const res = applyAction(state, { type: 'PLAY_CARD', player: 'P1', cardId: card!.id }, rng);
    expect(res.error).toBeUndefined();
    state = res.state;
    // Read the move from the event: after a touchdown the next kickoff has already moved the ball.
    const played = res.events.find((e) => e.type === 'CARD_PLAYED');
    after.push(played?.type === 'CARD_PLAYED' ? played.to : ballPosition(state.qubits));
    const bot = botAction(state, 'P2', rng, 'EASY');
    expect(bot?.type).toBe('PLAY_CARD');
    state = applyAction(state, bot!, rng).state;
  }
  return { state, after };
}

describe('tutorial lessons (rules.md §11, ui-spec §11)', () => {
  it('has the five lessons of rules.md §11, in order', () => {
    expect(TUTORIAL_LESSONS.map((l) => l.id)).toEqual([1, 2, 3, 4, 5]);
    // Lesson 2 teaches the basic gates in the order rules.md §11 lists them.
    expect(tutorialLesson(2).script).toEqual(['X', 'Z', 'H', 'S', 'SX', 'Y', 'I']);
    // Lesson 5 enters the fog, leaves by a second CNOT right after, re-enters, leaves by Measure.
    expect(tutorialLesson(5).script).toEqual(['CNOT', 'CNOT', 'CNOT', 'MEASURE']);
    expect(() => tutorialLesson(6)).toThrow();
  });

  it.each(TUTORIAL_LESSONS.map((l) => l.id))(
    'lesson %i: fixed start, learner first, the bot holds only I',
    (id) => {
      const lesson = tutorialLesson(id);
      const { state, events } = createTutorialGame(id);
      expect(state.config.mode).toBe('SOLO');
      expect(state.turn).toBe('P1');
      expect(ballPosition(state.qubits)).toBe(lesson.kickoff);
      expect(partnerPosition(state.qubits)).toBe('PLUS');
      expect(events).toEqual([{ type: 'KICKOFF', ball: lesson.kickoff }]);
      expect(state.hands.P1?.map((c) => c.kind)).toEqual(
        lesson.script.slice(0, 4).concat(Array(Math.max(0, 4 - lesson.script.length)).fill('I')),
      );
      expect(state.hands.P2?.every((c) => c.kind === 'I')).toBe(true);
      // Card ids are unique and the config counts match the real deck.
      const all = [...state.deck, ...(state.hands.P1 ?? []), ...(state.hands.P2 ?? [])];
      expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
      const total = Object.values(state.config.deckCounts).reduce((a, b) => a + b, 0);
      expect(total).toBe(all.length);
    },
  );

  it.each(TUTORIAL_LESSONS.map((l) => l.id))(
    'lesson %i: every scripted card is in hand when needed and moves the ball as expected',
    (id) => {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const { state, after } = playLesson(id, seed);
        const expected = EXPECTED[id]!;
        expect(after).toHaveLength(expected.length);
        after.forEach((pos, i) => {
          const want = expected[i]!;
          if (want === 'ZERO|ONE') expect(['ZERO', 'ONE']).toContain(pos);
          else expect(pos).toBe(want);
        });
        // The lesson never runs out of cards or ends the game on its own.
        expect(state.phase).toBe('PLAYING');
      }
    },
  );

  it('lesson 4: pushing into the red end zone scores nothing, moving into |+⟩ scores for Blue', () => {
    const { state } = playLesson(4, 7);
    expect(state.score).toEqual({ BLUE: 1, RED: 0 });
    const tds = state.log.filter((e) => e.type === 'TOUCHDOWN');
    expect(tds).toEqual([{ type: 'TOUCHDOWN', side: 'BLUE', player: 'P1' }]);
  });

  it('lesson 3: the first Measure on |0⟩ is a failed punt (the ball does not move)', () => {
    const { state } = playLesson(3, 8);
    const first = state.log.find((e) => e.type === 'CARD_PLAYED');
    expect(first).toMatchObject({ card: { kind: 'MEASURE' }, from: 'ZERO', to: 'ZERO' });
  });
});
