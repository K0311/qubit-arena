import { afterEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/accounts/memory-store';
import { Accounts } from '../src/accounts/accounts';
import type { RunningServer } from '../src/server';
import { studyCsv } from '../src/study/export';
import {
  finishGame,
  finishTutorial,
  giveConsent,
  newStudy,
  submitSurvey,
  submitTest,
  type StudyFailure,
  type StudyRecord,
} from '../src/study/study';
import { STUDY_QUESTIONS } from '../src/study/questions';
import { TestClient, withServer } from './helpers';

const at = (min: number) => new Date(Date.UTC(2027, 0, 20, 9, min));
let seed = 7;
const pick = (max: number) => (seed = (seed * 16807) % 2147483647) % max;
const ok = (r: StudyRecord | StudyFailure): StudyRecord => {
  if ('message' in r) throw new Error(r.message);
  return r;
};
/** Answers every question with the choice shown first. */
const sheet = (r: StudyRecord, test: 'PRE' | 'POST') =>
  r.order[test].map((q, i) => ({ questionId: q.questionId, choice: 0, ms: 1000 + i }));

function finished(code: string, open = 'the preview'): StudyRecord {
  let r = ok(giveConsent(newStudy(code, at(0), pick), { year: '2', experience: 'NONE' }, at(1)));
  r = ok(submitTest(r, 'PRE', sheet(r, 'PRE'), at(6)));
  r = ok(finishTutorial(r, at(13)));
  r = finishGame(r, {
    mode: 'SOLO',
    side: 'BLUE',
    durationMs: 600_000,
    blueScore: 7,
    redScore: 0,
    winner: 'BLUE',
    endReason: 'TARGET',
    challenge: true,
    finishedAt: at(28).toISOString(),
  })!;
  r = ok(submitTest(r, 'POST', sheet(r, 'POST'), at(33)));
  return ok(
    submitSurvey(
      r,
      { likert: [5, 4, 3, 2, 1, 2, 3, 4], open: { confusing: 'CNOT', helped: open, comments: '' } },
      at(36),
    ),
  );
}

/** Parses the RFC 4180 subset studyCsv writes: quoted fields may hold "", commas and newlines. */
function parse(csv: string): Record<string, string>[] {
  const rows: string[][] = [[]];
  let field = '';
  let quoted = false;
  const text = csv.replace(/^\uFEFF/u, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      rows.at(-1)!.push(field);
      field = '';
    } else if (c === '\r' && text[i + 1] === '\n') {
      rows.at(-1)!.push(field);
      field = '';
      rows.push([]);
      i++;
    } else field += c;
  }
  if (field || rows.at(-1)!.length) rows.at(-1)!.push(field);
  if (rows.at(-1)!.length === 0) rows.pop();
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i] ?? ''])));
}

describe('T-ST-10 study CSV export (user-study.md §5, P-7.4)', () => {
  it('writes one row per participant with scores, every answer, the game and the survey', () => {
    const r = finished('P07');
    const [row, ...rest] = parse(studyCsv([r]));
    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      code: 'P07',
      stage: 'DONE',
      year: '2',
      experience: 'NONE',
      pre_score: String(r.pre!.score),
      post_score: String(r.post!.score),
      gain: String(r.post!.score - r.pre!.score),
      mode: 'SOLO',
      side: 'BLUE',
      game_seconds: '600',
      challenge: '1',
      likert_1: '5',
      likert_8: '4',
      likert_9: '',
      likert_10: '',
      open_confusing: 'CNOT',
      survey_at: at(36).toISOString(),
    });
    // The question order each participant saw, by question id.
    expect(row!.pre_order).toBe(r.order.PRE.map((q) => q.questionId).join(' '));
    expect(row!.post_order).toBe(r.order.POST.map((q) => q.questionId).join(' '));
    // Each answer: the original choice as its letter in user-study.md §3, right or wrong,
    // where it was shown and the seconds taken.
    for (const test of ['pre', 'post'] as const) {
      for (const a of r[test]!.answers) {
        expect(row![`${test}_${a.questionId}`]).toBe('abcdef'[a.choice]);
        expect(row![`${test}_${a.questionId}_correct`]).toBe(a.correct ? '1' : '0');
        expect(row![`${test}_${a.questionId}_position`]).toBe(String(a.position + 1));
        expect(row![`${test}_${a.questionId}_seconds`]).toBe((a.ms / 1000).toFixed(1));
      }
    }
  });

  it('has the same columns for every participant, whatever step they reached', () => {
    const fresh = newStudy('P08', at(0), pick);
    const csv = studyCsv([finished('P07'), fresh]);
    const [done, started] = parse(csv);
    expect(Object.keys(done!)).toEqual(Object.keys(started!));
    expect(started).toMatchObject({ code: 'P08', stage: 'CONSENT', pre_score: '', mode: '' });
    for (const q of STUDY_QUESTIONS) expect(started![`post_${q.id}`]).toBe('');
  });

  it('keeps commas, quotes and new lines inside open answers, and stops spreadsheet formulas', () => {
    const tricky = 'a, "b"\nc';
    const [row] = parse(studyCsv([finished('P09', tricky)]));
    expect(row!.open_helped).toBe(tricky);
    const [evil] = parse(studyCsv([finished('P10', '=HYPERLINK("x")')]));
    expect(evil!.open_helped).toBe(`'=HYPERLINK("x")`);
  });

  it('starts with a byte order mark so Excel reads the kets, and lists codes in order', () => {
    const csv = studyCsv([finished('P2'), finished('P10'), finished('P1')]);
    expect(csv.startsWith(`${String.fromCharCode(0xfeff)}code,`)).toBe(true);
    expect(parse(csv).map((r) => r.code)).toEqual(['P1', 'P2', 'P10']);
  });
});

describe('T-ST-11 admin export endpoint (P-7.4)', () => {
  let server: RunningServer | undefined;
  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  async function start(adminToken?: string) {
    const store = new MemoryStore();
    await store.saveStudy(finished('P07'));
    server = await withServer({
      accounts: new Accounts(store, { secret: 'test-secret-0123456789' }),
      ...(adminToken ? { adminToken } : {}),
    });
    return `http://127.0.0.1:${server.port}/admin/study.csv`;
  }

  it('is off when ADMIN_TOKEN is not set', async () => {
    const url = await start();
    expect((await fetch(url)).status).toBe(404);
    expect((await fetch(url, { headers: { authorization: 'Bearer ' } })).status).toBe(404);
  });

  it('refuses a missing or wrong token', async () => {
    const url = await start('s3cret-token-for-tests');
    expect((await fetch(url)).status).toBe(401);
    const wrong = await fetch(url, { headers: { authorization: 'Bearer nope' } });
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).not.toContain('P07');
  });

  it('sends the CSV with the right token, with each study at its latest step', async () => {
    const url = await start('s3cret-token-for-tests');
    // A participant mid-study: the step just taken may still be on its way to the database.
    const c = await TestClient.connect(server!.port);
    c.send({ type: 'STUDY_START', code: 'P99' });
    await c.waitFor('STUDY_STATE', (m) => m.stage === 'CONSENT');
    c.send({ type: 'STUDY_CONSENT', background: {} });
    await c.waitFor('STUDY_STATE', (m) => m.stage === 'PRE');
    c.close();
    const res = await fetch(url, { headers: { authorization: 'Bearer s3cret-token-for-tests' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/csv; charset=utf-8/);
    expect(res.headers.get('content-disposition')).toMatch(/attachment; filename="study-.*\.csv"/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-study-count')).toBe('2');
    const rows = parse(await res.text());
    expect(rows.map((r) => [r.code, r.stage])).toEqual([
      ['P07', 'DONE'],
      ['P99', 'PRE'],
    ]);
  });

  it('still upgrades WebSocket connections on the same port', async () => {
    await start('s3cret-token-for-tests');
    const c = await TestClient.connect(server!.port);
    expect(c.messages[0]?.type).toBe('WELCOME');
    c.close();
  });
});
