import type { EndReason, Mode, Side, Winner } from '@qa/engine';
import { LIKERT_ITEMS, type ServerMessage } from '@qa/protocol';
import { STUDY_QUESTIONS, type StudyQuestion } from './questions';

export type StudyStage = 'CONSENT' | 'PRE' | 'TUTORIAL' | 'GAME' | 'POST' | 'SURVEY' | 'DONE';
export type StudyTest = 'PRE' | 'POST';
export type Experience = 'NONE' | 'HEARD' | 'STUDIED';

/** One question as shown: `choices` lists the original choice indices in the order shown. */
export type ShownQuestion = { questionId: string; choices: number[] };

export type StudyAnswer = {
  questionId: string;
  /** Where the question came in the test (0 = first). */
  position: number;
  /** The original choice index (user-study.md §3), not the index as shown. */
  choice: number;
  correct: boolean;
  ms: number;
};
export type StudyTestResult = { score: number; answers: StudyAnswer[]; submittedAt: string };

export type StudyGame = {
  mode: Mode;
  side: Side;
  durationMs: number;
  blueScore: number;
  redScore: number;
  winner: Winner;
  endReason: EndReason;
  /** The game went to the Quantum Challenge, whose questions are like the test's. */
  challenge: boolean;
  finishedAt: string;
};

export type StudySurvey = {
  likert: number[];
  open: { confusing: string; helped: string; comments: string };
  submittedAt: string;
};

/** Everything saved for one participant (user-study.md §5). Times are ISO strings. */
export type StudyRecord = {
  code: string;
  stage: StudyStage;
  createdAt: string;
  background: { year?: string; programme?: string; experience?: Experience } | null;
  consentAt: string | null;
  order: Record<StudyTest, ShownQuestion[]>;
  pre: StudyTestResult | null;
  post: StudyTestResult | null;
  tutorialDoneAt: string | null;
  game: StudyGame | null;
  survey: StudySurvey | null;
};

export type StudyFailure = { code: 'WRONG_PHASE' | 'BAD_MESSAGE'; message: string };
const fail = (code: StudyFailure['code'], message: string): StudyFailure => ({ code, message });
const wrongStep = (stage: StudyStage) => fail('WRONG_PHASE', `the study is at step ${stage}`);

/** A random whole number in [0, max). */
export type Pick = (max: number) => number;

function shuffled<T>(items: readonly T[], pick: Pick): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function newOrder(pick: Pick): ShownQuestion[] {
  return shuffled(STUDY_QUESTIONS, pick).map((q) => ({
    questionId: q.id,
    choices: shuffled(
      q.choices.map((_, i) => i),
      pick,
    ),
  }));
}

const sameOrder = (a: ShownQuestion[], b: ShownQuestion[]) =>
  a.every((q, i) => q.questionId === b[i]?.questionId);

/**
 * A new participant. Both orders are fixed now, so a reload shows the same test, and the
 * post-test never repeats the pre-test's question order (user-study.md §1, testing effect).
 */
export function newStudy(code: string, now: Date, pick: Pick): StudyRecord {
  const pre = newOrder(pick);
  let post = newOrder(pick);
  while (sameOrder(pre, post)) post = newOrder(pick);
  return {
    code,
    stage: 'CONSENT',
    createdAt: now.toISOString(),
    background: null,
    consentAt: null,
    order: { PRE: pre, POST: post },
    pre: null,
    post: null,
    tutorialDoneAt: null,
    game: null,
    survey: null,
  };
}

const bank = (id: string): StudyQuestion => STUDY_QUESTIONS.find((q) => q.id === id)!;

export function giveConsent(
  r: StudyRecord,
  background: NonNullable<StudyRecord['background']>,
  now: Date,
): StudyRecord | StudyFailure {
  if (r.stage !== 'CONSENT') return wrongStep(r.stage);
  const clean = Object.fromEntries(
    Object.entries(background).filter(([, v]) => v !== undefined && v !== ''),
  ) as NonNullable<StudyRecord['background']>;
  return { ...r, stage: 'PRE', background: clean, consentAt: now.toISOString() };
}

/** Scores one whole answer sheet. `choice` in the sheet is the index as shown. */
export function submitTest(
  r: StudyRecord,
  test: StudyTest,
  sheet: readonly { questionId: string; choice: number; ms: number }[],
  now: Date,
): StudyRecord | StudyFailure {
  if (r.stage !== test) return wrongStep(r.stage);
  const order = r.order[test];
  const byId = new Map(sheet.map((a) => [a.questionId, a]));
  if (sheet.length !== order.length || byId.size !== order.length) {
    return fail('BAD_MESSAGE', `answer each of the ${order.length} questions once`);
  }
  const answers: StudyAnswer[] = [];
  for (const [position, shown] of order.entries()) {
    const given = byId.get(shown.questionId);
    if (!given) return fail('BAD_MESSAGE', `no answer for ${shown.questionId}`);
    const choice = shown.choices[given.choice];
    if (choice === undefined) return fail('BAD_MESSAGE', `no such choice for ${shown.questionId}`);
    answers.push({
      questionId: shown.questionId,
      position,
      choice,
      correct: choice === bank(shown.questionId).answer,
      ms: given.ms,
    });
  }
  const result = {
    score: answers.filter((a) => a.correct).length,
    answers,
    submittedAt: now.toISOString(),
  };
  return test === 'PRE'
    ? { ...r, stage: 'TUTORIAL', pre: result }
    : { ...r, stage: 'SURVEY', post: result };
}

export function finishTutorial(r: StudyRecord, now: Date): StudyRecord | StudyFailure {
  if (r.stage !== 'TUTORIAL') return wrongStep(r.stage);
  return { ...r, stage: 'GAME', tutorialDoneAt: now.toISOString() };
}

/** The study game ended; null when the study is not waiting for one. */
export function finishGame(r: StudyRecord, game: StudyGame): StudyRecord | null {
  if (r.stage !== 'GAME') return null;
  return { ...r, stage: 'POST', game };
}

export function submitSurvey(
  r: StudyRecord,
  survey: Omit<StudySurvey, 'submittedAt'>,
  now: Date,
): StudyRecord | StudyFailure {
  if (r.stage !== 'SURVEY') return wrongStep(r.stage);
  const items = LIKERT_ITEMS[r.game?.mode ?? 'SOLO'];
  if (survey.likert.length !== items) {
    return fail('BAD_MESSAGE', `answer the ${items} survey items`);
  }
  return {
    ...r,
    stage: 'DONE',
    survey: {
      likert: [...survey.likert],
      open: { ...survey.open },
      submittedAt: now.toISOString(),
    },
  };
}

/**
 * What the participant may see now: the open test's questions without answers, and the scores
 * with every answer only once the study is done.
 */
export function studyState(r: StudyRecord): Extract<ServerMessage, { type: 'STUDY_STATE' }> {
  const testing = r.stage === 'PRE' || r.stage === 'POST';
  const questions = testing
    ? r.order[r.stage as StudyTest].map((s) => {
        const q = bank(s.questionId);
        return { id: q.id, prompt: q.prompt, choices: s.choices.map((i) => q.choices[i]!) };
      })
    : [];
  let result = null;
  if (r.stage === 'DONE' && r.pre && r.post) {
    const given = (res: StudyTestResult, id: string) =>
      res.answers.find((a) => a.questionId === id)!;
    result = {
      pre: r.pre.score,
      post: r.post.score,
      total: STUDY_QUESTIONS.length,
      review: STUDY_QUESTIONS.map((q) => {
        const pre = given(r.pre!, q.id);
        const post = given(r.post!, q.id);
        return {
          id: q.id,
          prompt: q.prompt,
          correct: q.choices[q.answer]!,
          pre: q.choices[pre.choice]!,
          post: q.choices[post.choice]!,
          preCorrect: pre.correct,
          postCorrect: post.correct,
        };
      }),
    };
  }
  return {
    type: 'STUDY_STATE',
    code: r.code,
    stage: r.stage,
    gameMode: r.game?.mode ?? null,
    questions,
    result,
  };
}
