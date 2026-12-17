import { LIKERT_ITEMS } from '@qa/protocol';
import { STUDY_QUESTIONS } from './questions';
import type { StudyRecord, StudyTestResult } from './study';

/** Choice letters as user-study.md §3 prints them. */
const LETTERS = 'abcdef';
const LIKERT_MAX = Math.max(...Object.values(LIKERT_ITEMS));

type Column = [
  header: string,
  value: (r: StudyRecord) => string | number | boolean | null | undefined,
];

function answerColumns(test: 'pre' | 'post'): Column[] {
  const of = (r: StudyRecord, id: string) =>
    (r[test] as StudyTestResult | null)?.answers.find((a) => a.questionId === id);
  return STUDY_QUESTIONS.flatMap((q): Column[] => [
    [
      `${test}_${q.id}`,
      (r) => {
        const a = of(r, q.id);
        return a ? LETTERS[a.choice] : null;
      },
    ],
    [`${test}_${q.id}_correct`, (r) => of(r, q.id)?.correct],
    [
      `${test}_${q.id}_position`,
      (r) => {
        const a = of(r, q.id);
        return a ? a.position + 1 : null;
      },
    ],
    [
      `${test}_${q.id}_seconds`,
      (r) => {
        const a = of(r, q.id);
        return a ? (a.ms / 1000).toFixed(1) : null;
      },
    ],
  ]);
}

/**
 * One row per participant, the same columns for everyone (user-study.md §5), so the file opens
 * straight into a spreadsheet or R/Python for P-7.5. Empty cells are steps not reached.
 */
const COLUMNS: Column[] = [
  ['code', (r) => r.code],
  ['stage', (r) => r.stage],
  ['created_at', (r) => r.createdAt],
  ['year', (r) => r.background?.year],
  ['programme', (r) => r.background?.programme],
  ['experience', (r) => r.background?.experience],
  ['consent_at', (r) => r.consentAt],
  ['pre_score', (r) => r.pre?.score],
  ['post_score', (r) => r.post?.score],
  ['gain', (r) => (r.pre && r.post ? r.post.score - r.pre.score : null)],
  ['pre_at', (r) => r.pre?.submittedAt],
  ['post_at', (r) => r.post?.submittedAt],
  ['pre_order', (r) => r.order.PRE.map((q) => q.questionId).join(' ')],
  ['post_order', (r) => r.order.POST.map((q) => q.questionId).join(' ')],
  ...answerColumns('pre'),
  ...answerColumns('post'),
  ['tutorial_done_at', (r) => r.tutorialDoneAt],
  ['mode', (r) => r.game?.mode],
  ['side', (r) => r.game?.side],
  ['game_seconds', (r) => (r.game ? Math.round(r.game.durationMs / 1000) : null)],
  ['blue_score', (r) => r.game?.blueScore],
  ['red_score', (r) => r.game?.redScore],
  ['winner', (r) => r.game?.winner],
  ['end_reason', (r) => r.game?.endReason],
  ['challenge', (r) => r.game?.challenge],
  ['game_at', (r) => r.game?.finishedAt],
  ...Array.from({ length: LIKERT_MAX }, (_, i): Column => [
    `likert_${i + 1}`,
    (r) => r.survey?.likert[i],
  ]),
  ['open_confusing', (r) => r.survey?.open.confusing],
  ['open_helped', (r) => r.survey?.open.helped],
  ['open_comments', (r) => r.survey?.open.comments],
  ['survey_at', (r) => r.survey?.submittedAt],
];

/**
 * RFC 4180 field. Free text that starts like a formula gets a leading ' so a spreadsheet shows it
 * instead of running it (participants type the open answers).
 */
function cell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Byte order mark, so Excel reads ⟩ and Thai as UTF-8. Written as a code: tools strip the raw character. */
const BOM = String.fromCharCode(0xfeff);

const byCode = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** The CSV of every study record (P-7.4), with a BOM so Excel reads ⟩ and Thai as UTF-8. */
export function studyCsv(records: readonly StudyRecord[]): string {
  const lines = [COLUMNS.map(([h]) => h).join(',')];
  for (const r of [...records].sort((a, b) => byCode.compare(a.code, b.code))) {
    lines.push(COLUMNS.map(([, value]) => cell(value(r))).join(','));
  }
  return `${BOM}${lines.join('\r\n')}\r\n`;
}
