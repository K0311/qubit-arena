import { describe, expect, it } from 'vitest';
import { parseClientMessage, parseServerMessage, type ServerMessage } from '../src/index';

// P-7.3 study mode (architecture.md §5, user-study.md).
describe('study messages', () => {
  it('accepts the participant intents', () => {
    const ok = [
      { type: 'STUDY_START', code: 'P07' },
      { type: 'STUDY_CONSENT', background: {} },
      {
        type: 'STUDY_CONSENT',
        background: { year: '3', programme: 'ICT', experience: 'HEARD' },
      },
      {
        type: 'STUDY_ANSWERS',
        test: 'PRE',
        answers: [{ questionId: 'Q1', choice: 2, ms: 5300 }],
      },
      { type: 'STUDY_TUTORIAL_DONE' },
      {
        type: 'STUDY_SURVEY',
        likert: [5, 4, 4, 3, 5, 4, 5, 5],
        open: { confusing: 'the fog', helped: 'preview', comments: '' },
      },
    ];
    for (const m of ok) expect(parseClientMessage(m)).toMatchObject({ ok: true });
  });

  it('refuses bad codes, choices, times, ratings and long open answers', () => {
    const bad = [
      { type: 'STUDY_START', code: 'a' },
      { type: 'STUDY_START', code: 'P 07' },
      { type: 'STUDY_START', code: 'X'.repeat(17) },
      { type: 'STUDY_CONSENT', background: { experience: 'EXPERT' } },
      { type: 'STUDY_ANSWERS', test: 'MID', answers: [] },
      { type: 'STUDY_ANSWERS', test: 'PRE', answers: [{ questionId: 'Q1', choice: 6, ms: 1 }] },
      { type: 'STUDY_ANSWERS', test: 'PRE', answers: [{ questionId: 'Q1', choice: 1, ms: -1 }] },
      // An answer sheet never says which answer is right or what it scored.
      {
        type: 'STUDY_ANSWERS',
        test: 'PRE',
        answers: [{ questionId: 'Q1', choice: 1, ms: 1, correct: true }],
      },
      { type: 'STUDY_SURVEY', likert: [6, 4, 4, 3, 5, 4, 5, 5], open: {} },
      { type: 'STUDY_SURVEY', likert: [5, 4, 4], open: {} },
      {
        type: 'STUDY_SURVEY',
        likert: [5, 4, 4, 3, 5, 4, 5, 5],
        open: { confusing: 'x'.repeat(1001), helped: '', comments: '' },
      },
    ];
    for (const m of bad)
      expect(parseClientMessage(m), JSON.stringify(m)).toMatchObject({ ok: false });
  });

  const state = {
    type: 'STUDY_STATE',
    code: 'P07',
    stage: 'PRE',
    gameMode: null,
    questions: [{ id: 'Q3', prompt: 'The ball is at |+⟩. You play S.', choices: ['|i⟩', '|0⟩'] }],
    result: null,
  } satisfies ServerMessage;

  it('a study state during a test carries the questions but never an answer', () => {
    expect(parseServerMessage(state)).toMatchObject({ ok: true });
    const leak = { ...state, questions: [{ ...state.questions[0], answer: 0 }] };
    expect(parseServerMessage(leak)).toMatchObject({ ok: false });
  });

  it('only a finished study carries scores and the review', () => {
    const done = {
      ...state,
      stage: 'DONE',
      gameMode: 'SOLO',
      questions: [],
      result: {
        pre: 4,
        post: 8,
        total: 10,
        review: [
          {
            id: 'Q3',
            prompt: 'The ball is at |+⟩. You play S.',
            correct: '|i⟩',
            pre: '|0⟩',
            post: '|i⟩',
            preCorrect: false,
            postCorrect: true,
          },
        ],
      },
    };
    expect(parseServerMessage(done)).toMatchObject({ ok: true });
    expect(parseServerMessage({ ...done, stage: 'POST' })).toMatchObject({ ok: false });
    expect(parseServerMessage({ ...state, stage: 'DONE' })).toMatchObject({ ok: false });
  });
});
