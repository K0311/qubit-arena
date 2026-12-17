import { describe, expect, it } from 'vitest';
import {
  applyCnot,
  applyGate,
  BLOCH_VECTORS,
  ballPosition,
  botAction,
  GATE_TABLE,
  mulberry32,
  productState,
  type Position,
} from '@qa/engine';
import type { ServerMessage } from '@qa/protocol';
import { GameServer } from '../src/game-server';
import { ManualScheduler } from '../src/scheduler';
import { STUDY_QUESTIONS } from '../src/study/questions';
import { MemClient, NO_LIMITS } from './mem-client';

type StudyState = Extract<ServerMessage, { type: 'STUDY_STATE' }>;

function setup() {
  const clock = new ManualScheduler();
  const sent: ServerMessage[] = [];
  const server = new GameServer({
    scheduler: clock,
    limits: NO_LIMITS,
    botThinkMs: 1_000,
    onSend: (_s, msg) => sent.push(msg),
  });
  return { clock, server, sent, join: (token?: string) => new MemClient(server, token) };
}

const study = (c: MemClient): StudyState => c.latest('STUDY_STATE');
const lastError = (c: MemClient) => c.latest('ERROR');

/** Answers the open test: the right one when `right`, otherwise the first wrong choice. */
function answerSheet(state: StudyState, right: (id: string) => boolean) {
  return state.questions.map((q) => {
    const bank = STUDY_QUESTIONS.find((b) => b.id === q.id)!;
    const correct = q.choices.indexOf(bank.choices[bank.answer]!);
    const wrong = q.choices.findIndex((_, i) => i !== correct);
    return { questionId: q.id, choice: right(q.id) ? correct : wrong, ms: 4_000 };
  });
}

/** The participant plays one Bot Arena game to the end, playing legal cards. */
function playGame(
  server: GameServer,
  clock: ManualScheduler,
  me: MemClient,
  mode: 'SOLO' | 'TEAM',
) {
  me.say({ type: 'BOT_GAME', mode, playerName: 'P07' });
  const code = me.latest('ROOM_STATE').room.code;
  const rng = mulberry32(5);
  for (let step = 0; step < 20_000; step++) {
    const room = server.room(code)!;
    const state = room.state!;
    if (state.phase === 'FINISHED') return;
    const seat = room.seatOf(me.session);
    const action = seat ? botAction(state, seat, rng) : null;
    if (action?.type === 'PLAY_CARD') me.say({ type: 'PLAY_CARD', cardId: action.cardId });
    if (action?.type === 'CHALLENGE_ANSWER') {
      me.say({ type: 'CHALLENGE_ANSWER', questionId: action.questionId, choice: action.choice });
    }
    clock.advance(1_000);
  }
  throw new Error('game did not finish');
}

/** Walks a new participant up to (not into) the given step. */
async function reach(
  stage: 'PRE' | 'TUTORIAL' | 'GAME' | 'POST' | 'SURVEY',
  mode: 'SOLO' | 'TEAM' = 'SOLO',
) {
  const env = setup();
  const me = env.join();
  me.say({ type: 'STUDY_START', code: 'p07' });
  // Opening a study reads the store, so its answer comes after the database call.
  await env.server.idle();
  if (stage === 'PRE') return { ...env, me };
  me.say({ type: 'STUDY_CONSENT', background: { experience: 'NONE' } });
  if (stage === 'TUTORIAL') return { ...env, me };
  me.say({ type: 'STUDY_ANSWERS', test: 'PRE', answers: answerSheet(study(me), () => false) });
  if (stage === 'GAME') return { ...env, me };
  me.say({ type: 'STUDY_TUTORIAL_DONE' });
  if (stage === 'POST') {
    // Callers that need the game played call playGame themselves.
    return { ...env, me };
  }
  playGame(env.server, env.clock, me, mode);
  me.say({ type: 'STUDY_ANSWERS', test: 'POST', answers: answerSheet(study(me), () => true) });
  return { ...env, me };
}

describe('T-ST-06 the study answer key agrees with the engine (CLAUDE.md rule 5)', () => {
  it('has the 10 questions of user-study.md §3, each with one answer', () => {
    expect(STUDY_QUESTIONS.map((q) => q.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `Q${i + 1}`),
    );
    for (const q of STUDY_QUESTIONS) {
      expect(q.check.outcomes).toHaveLength(q.choices.length);
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.choices.length);
    }
  });

  it.each(STUDY_QUESTIONS.map((q) => [q.id, q] as const))('%s', (_id, q) => {
    const c = q.check;
    let truth: unknown;
    switch (c.kind) {
      case 'GATE':
        truth = GATE_TABLE[c.gate][c.from];
        expect(truth).toBe(applyGate(c.gate, c.from));
        break;
      case 'MEASURE': {
        // On the z axis the ball stays put; anywhere on the equator it is a coin flip.
        const z = BLOCH_VECTORS[c.from][2];
        truth = Math.abs(z) < 1e-9 ? 'RANDOM' : z > 0 ? 'ZERO' : 'ONE';
        break;
      }
      case 'SCORE': {
        const lands = (g: (typeof c.outcomes)[number]): Position =>
          g === 'MEASURE' ? c.from : GATE_TABLE[g][c.from];
        const scoring = c.outcomes.filter((g) => lands(g) === c.endZone);
        expect(scoring).toHaveLength(1);
        truth = scoring[0];
        break;
      }
      case 'CNOT':
        truth = ballPosition(applyCnot(productState(c.partner, c.ball)));
        break;
    }
    expect(c.outcomes.filter((o) => o === truth)).toHaveLength(1);
    expect(c.outcomes[q.answer]).toBe(truth);
  });
});

describe('study mode (P-7.3, user-study.md §1)', () => {
  it('T-ST-01 a new code opens at consent; the same code resumes, also on a new connection', async () => {
    const { join, server } = setup();
    const a = join();
    a.say({ type: 'STUDY_START', code: 'p07' });
    await server.idle();
    expect(study(a)).toMatchObject({ code: 'P07', stage: 'CONSENT', questions: [], result: null });
    a.say({ type: 'STUDY_CONSENT', background: {} });
    expect(study(a).stage).toBe('PRE');

    const b = join();
    b.say({ type: 'STUDY_START', code: 'P07' });
    await server.idle();
    expect(study(b).stage).toBe('PRE');
    expect(study(b).questions.map((q) => q.id)).toEqual(study(a).questions.map((q) => q.id));

    // A reconnect with the session token keeps the study without a new STUDY_START.
    const again = join(a.session.token);
    again.say({ type: 'STUDY_TUTORIAL_DONE' });
    expect(lastError(again).code).toBe('WRONG_PHASE');
  });

  it('T-ST-02 the steps go in order and each test is taken once', async () => {
    const { me } = await reach('PRE');
    me.say({ type: 'STUDY_ANSWERS', test: 'PRE', answers: [] });
    expect(lastError(me).code).toBe('WRONG_PHASE'); // no consent yet
    me.say({ type: 'STUDY_CONSENT', background: {} });
    me.say({ type: 'STUDY_TUTORIAL_DONE' });
    expect(lastError(me).code).toBe('WRONG_PHASE');
    me.say({ type: 'STUDY_ANSWERS', test: 'POST', answers: answerSheet(study(me), () => true) });
    expect(lastError(me).code).toBe('WRONG_PHASE');
    me.say({ type: 'STUDY_ANSWERS', test: 'PRE', answers: answerSheet(study(me), () => true) });
    expect(study(me).stage).toBe('TUTORIAL');
    me.say({ type: 'STUDY_ANSWERS', test: 'PRE', answers: [] });
    expect(lastError(me).code).toBe('WRONG_PHASE');
    me.say({ type: 'STUDY_CONSENT', background: {} });
    expect(lastError(me).code).toBe('WRONG_PHASE');
    me.say({ type: 'STUDY_TUTORIAL_DONE' });
    expect(study(me).stage).toBe('GAME');
    me.say({
      type: 'STUDY_SURVEY',
      likert: [3, 3, 3, 3, 3, 3, 3, 3],
      open: { confusing: '', helped: '', comments: '' },
    });
    expect(lastError(me).code).toBe('WRONG_PHASE');
  });

  it('a study message without STUDY_START is refused', () => {
    const { join } = setup();
    const me = join();
    me.say({ type: 'STUDY_TUTORIAL_DONE' });
    expect(lastError(me).code).toBe('WRONG_PHASE');
  });

  it('T-ST-03 no answer, score or review is sent before the study is done', async () => {
    const { me, sent } = await reach('SURVEY');
    const before = sent.filter((m) => m.type === 'STUDY_STATE') as StudyState[];
    expect(before.length).toBeGreaterThan(3);
    for (const m of before) {
      expect(m.result).toBeNull();
      expect(JSON.stringify(m)).not.toMatch(/"answer"|"correct"|"score"/);
    }
    me.say({
      type: 'STUDY_SURVEY',
      likert: [5, 5, 4, 4, 3, 3, 5, 5],
      open: { confusing: '', helped: '', comments: '' },
    });
    expect(study(me).result).not.toBeNull();
  });

  it('T-ST-04 both tests ask the same 10 questions, each in its own order', async () => {
    // Over a few participants, the orders must differ between pre and post every time, and
    // the choices must be shuffled for at least some of them.
    let choicesMoved = false;
    for (let i = 0; i < 5; i++) {
      const { me, server, clock } = await reach('POST');
      const pre = me.msgs.filter((m) => m.type === 'STUDY_STATE').find((m) => m.stage === 'PRE')!;
      playGame(server, clock, me, 'SOLO');
      const post = study(me);
      expect(post.stage).toBe('POST');
      const ids = (s: StudyState) => s.questions.map((q) => q.id);
      expect([...ids(pre)].sort()).toEqual(STUDY_QUESTIONS.map((q) => q.id).sort());
      expect([...ids(post)].sort()).toEqual([...ids(pre)].sort());
      expect(ids(post)).not.toEqual(ids(pre));
      for (const q of [...pre.questions, ...post.questions]) {
        const bank = STUDY_QUESTIONS.find((b) => b.id === q.id)!;
        expect([...q.choices].sort()).toEqual([...bank.choices].sort());
        expect(q.prompt).toBe(bank.prompt);
        if (q.choices.some((c, k) => c !== bank.choices[k])) choicesMoved = true;
      }
    }
    expect(choicesMoved).toBe(true);
  });

  it('T-ST-05 an answer sheet must answer every question once with a valid choice', async () => {
    const { me } = await reach('TUTORIAL');
    const sheet = answerSheet(study(me), () => true);
    const bad = [
      sheet.slice(1),
      [...sheet.slice(1), sheet[1]!],
      [...sheet.slice(1), { ...sheet[0]!, questionId: 'Q99' }],
      [{ ...sheet[0]!, choice: 5 }, ...sheet.slice(1)],
    ];
    for (const answers of bad) {
      me.say({ type: 'STUDY_ANSWERS', test: 'PRE', answers });
      expect(lastError(me).code).toBe('BAD_MESSAGE');
      expect(study(me).stage).toBe('PRE');
    }
  });

  it('T-ST-05 / T-ST-08 scores on the server and shows both answers when done', async () => {
    const { me, server } = await reach('SURVEY');
    me.say({
      type: 'STUDY_SURVEY',
      likert: [5, 5, 4, 4, 3, 3, 5, 5],
      open: { confusing: 'the fog', helped: 'the preview', comments: '' },
    });
    const done = study(me);
    expect(done.stage).toBe('DONE');
    expect(done.gameMode).toBe('SOLO');
    // reach() answers the pre-test all wrong and the post-test all right.
    expect(done.result).toMatchObject({ pre: 0, post: 10, total: 10 });
    expect(done.result!.review).toHaveLength(10);
    for (const r of done.result!.review) {
      const bank = STUDY_QUESTIONS.find((b) => b.id === r.id)!;
      expect(r.correct).toBe(bank.choices[bank.answer]);
      expect(r).toMatchObject({ preCorrect: false, postCorrect: true, post: r.correct });
      expect(r.pre).not.toBe(r.correct);
    }

    await server.idle();
    const saved = await server.studyRecord('P07');
    expect(saved?.pre?.answers).toHaveLength(10);
    const first = saved!.pre!.answers[0]!;
    // The original choice, the position it was shown at, and the time taken.
    expect(first).toMatchObject({ correct: false, ms: 4_000 });
    expect(first.position).toBe(0);
    expect(saved!.survey).toMatchObject({ likert: [5, 5, 4, 4, 3, 3, 5, 5] });
    expect(saved!.survey!.open.confusing).toBe('the fog');
  });

  it('T-ST-07 a finished game moves the study on and saves it; a tutorial does not', async () => {
    const { me, server, clock } = await reach('POST');
    expect(study(me).stage).toBe('GAME');
    me.say({ type: 'TUTORIAL', lesson: 1, playerName: 'P07' });
    me.say({ type: 'LEAVE' });
    expect(study(me).stage).toBe('GAME');
    playGame(server, clock, me, 'TEAM');
    expect(study(me)).toMatchObject({ stage: 'POST', gameMode: 'TEAM' });
    await server.idle();
    const game = (await server.studyRecord('P07'))!.game!;
    expect(game).toMatchObject({ mode: 'TEAM', side: 'BLUE' });
    expect(game.durationMs).toBeGreaterThan(0);
    expect(typeof game.challenge).toBe('boolean');
    expect(['BLUE', 'RED', 'DRAW']).toContain(game.winner);
  });

  it('T-ST-08 the survey has 8 items after Solo and 10 after Team', async () => {
    const open = { confusing: '', helped: '', comments: '' };
    const solo = (await reach('SURVEY', 'SOLO')).me;
    solo.say({ type: 'STUDY_SURVEY', likert: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3], open });
    expect(lastError(solo).code).toBe('BAD_MESSAGE');
    solo.say({ type: 'STUDY_SURVEY', likert: [3, 3, 3, 3, 3, 3, 3, 3], open });
    expect(study(solo).stage).toBe('DONE');

    const team = (await reach('SURVEY', 'TEAM')).me;
    team.say({ type: 'STUDY_SURVEY', likert: [3, 3, 3, 3, 3, 3, 3, 3], open });
    expect(lastError(team).code).toBe('BAD_MESSAGE');
    team.say({ type: 'STUDY_SURVEY', likert: [3, 3, 3, 3, 3, 3, 3, 3, 4, 4], open });
    expect(study(team).stage).toBe('DONE');
  });
});
