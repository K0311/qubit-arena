import { describe, expect, it } from 'vitest';
import {
  applyCnot,
  applySingleGate,
  ballPosition,
  kickoffState,
  SINGLE_GATES,
  TUTORIAL_LESSONS,
  type SingleGate,
  type TwoQubitState,
} from '@qa/engine';
import { LESSONS, lessonStep, isUnlocked, loadDone, markDone } from './tutorial-lessons';

const isSingle = (k: string): k is SingleGate => (SINGLE_GATES as readonly string[]).includes(k);

describe('tutorial copy (ui-spec §11)', () => {
  it('has one copy per engine lesson, with one coach step per scripted card', () => {
    expect(LESSONS.map((l) => l.id)).toEqual(TUTORIAL_LESSONS.map((l) => l.id));
    for (const lesson of TUTORIAL_LESSONS) {
      const copy = LESSONS.find((l) => l.id === lesson.id)!;
      expect(copy.steps.map((s) => s.card)).toEqual(lesson.script);
    }
  });

  it('every destination named in the copy is what the gate matrices give', () => {
    for (const lesson of TUTORIAL_LESSONS) {
      const copy = LESSONS.find((l) => l.id === lesson.id)!;
      let q: TwoQubitState | null = kickoffState(lesson.kickoff);
      for (const step of copy.steps) {
        if (step.card === 'MEASURE') {
          // 50/50 from a superposition: the copy must not promise a square, and later steps
          // cannot be checked from here.
          const before = ballPosition(q!);
          if (before === 'ZERO' || before === 'ONE') expect(step.to).toBe(before);
          else expect(step.to).toBeUndefined();
          q = step.to ? q : null;
          if (!q) break;
          continue;
        }
        q =
          step.card === 'CNOT'
            ? applyCnot(q!)
            : isSingle(step.card)
              ? applySingleGate(q!, step.card)
              : q;
        expect(step.to, `lesson ${lesson.id} ${step.card}`).toBe(ballPosition(q!));
      }
    }
  });

  it('progress follows the learner’s own cards only', () => {
    const log = [
      { type: 'KICKOFF', ball: 'ZERO' },
      {
        type: 'CARD_PLAYED',
        player: 'P1',
        card: { id: 1, kind: 'X' },
        from: 'ZERO',
        to: 'ONE',
        byTimeout: false,
      },
      {
        type: 'CARD_PLAYED',
        player: 'P2',
        card: { id: 2, kind: 'I' },
        from: 'ONE',
        to: 'ONE',
        byTimeout: false,
      },
    ] as const;
    expect(lessonStep(log)).toBe(1);
    expect(lessonStep(log.slice(0, 1))).toBe(0);
  });

  it('stores finished lessons and unlocks the next one', () => {
    localStorage.clear();
    expect(loadDone()).toEqual([]);
    expect(isUnlocked(1, [])).toBe(true);
    expect(isUnlocked(2, [])).toBe(false);
    markDone(1);
    markDone(1);
    expect(loadDone()).toEqual([1]);
    expect(isUnlocked(2, loadDone())).toBe(true);
  });
});
