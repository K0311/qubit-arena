import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { studyCodeSchema, type StudyQuestionView } from '@qa/protocol';
import { Button } from '../components/ui/button';
import { Panel } from '../components/ui/panel';
import { en } from '../i18n/en';
import { LESSONS, loadDone } from '../lib/tutorial-lessons';
import { send } from '../net/connection';
import { usePlayerName } from '../state/player-name';
import { studyCode } from '../state/study-code';
import { useGame, type StudyState } from '../state/store';
import './study.css';

const t = en.study;
type Stage = StudyState['stage'];
/** The steps a participant counts; Done is the end, not a step. */
const STEPS: readonly Stage[] = ['CONSENT', 'PRE', 'TUTORIAL', 'GAME', 'POST', 'SURVEY'];
const EXPERIENCE = ['NONE', 'HEARD', 'STUDIED'] as const;

function CodeForm({ initial }: { initial: string }) {
  const [code, setCode] = useState(initial);
  const [bad, setBad] = useState(false);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!studyCodeSchema.safeParse(clean).success) return setBad(true);
    send({ type: 'STUDY_START', code: clean });
  };
  return (
    <Panel accent="cyan" className="study__panel">
      <form onSubmit={submit} className="study__form">
        <label className="field">
          <span className="caption">{t.codeLabel}</span>
          <input
            data-testid="study-code"
            value={code}
            maxLength={16}
            autoFocus
            onChange={(e) => {
              setCode(e.target.value);
              setBad(false);
            }}
          />
        </label>
        <p className="muted small">{bad ? t.codeBad : t.codeHint}</p>
        <Button type="submit" data-testid="study-code-submit">
          {t.start}
        </Button>
      </form>
    </Panel>
  );
}

function Consent() {
  const [agree, setAgree] = useState(false);
  const [year, setYear] = useState('');
  const [programme, setProgramme] = useState('');
  const [experience, setExperience] = useState<(typeof EXPERIENCE)[number] | null>(null);
  return (
    <Panel accent="cyan" className="study__panel">
      <p className="study__consent">{t.consent}</p>
      <fieldset className="study__background">
        <legend className="caption">{t.background}</legend>
        <div className="row wrap">
          <label className="field">
            <span className="caption">{t.year}</span>
            <input value={year} maxLength={40} onChange={(e) => setYear(e.target.value)} />
          </label>
          <label className="field">
            <span className="caption">{t.programme}</span>
            <input
              value={programme}
              maxLength={80}
              onChange={(e) => setProgramme(e.target.value)}
            />
          </label>
        </div>
        <span className="caption">{t.experience}</span>
        <div className="segmented" role="radiogroup" aria-label={t.experience}>
          {EXPERIENCE.map((x) => (
            <button
              key={x}
              type="button"
              role="radio"
              aria-checked={experience === x}
              className={experience === x ? 'is-on' : ''}
              data-testid={`study-experience-${x}`}
              onClick={() => setExperience(x)}
            >
              {t.experienceOptions[x]}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="study__agree">
        <input
          type="checkbox"
          checked={agree}
          data-testid="study-consent-agree"
          onChange={(e) => setAgree(e.target.checked)}
        />
        <span>{t.agree}</span>
      </label>
      <Button
        disabled={!agree}
        data-testid="study-start"
        onClick={() =>
          send({
            type: 'STUDY_CONSENT',
            background: {
              ...(year.trim() ? { year: year.trim() } : {}),
              ...(programme.trim() ? { programme: programme.trim() } : {}),
              ...(experience ? { experience } : {}),
            },
          })
        }
      >
        {t.startQuiz}
      </Button>
    </Panel>
  );
}

/**
 * One question at a time, no going back and no sign of right or wrong (user-study.md §1). The
 * time on each question is measured here and sent with the answers.
 */
function Quiz({ test, questions }: { test: 'PRE' | 'POST'; questions: StudyQuestionView[] }) {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [sent, setSent] = useState(false);
  const answers = useRef<{ questionId: string; choice: number; ms: number }[]>([]);
  const shownAt = useRef(performance.now());
  const q = questions[index];
  useEffect(() => {
    shownAt.current = performance.now();
  }, [index]);
  if (!q) return null;
  const last = index === questions.length - 1;
  const next = () => {
    if (choice === null) return;
    const ms = Math.min(3_600_000, Math.round(performance.now() - shownAt.current));
    answers.current = [...answers.current, { questionId: q.id, choice, ms }];
    if (last) {
      setSent(true);
      send({ type: 'STUDY_ANSWERS', test, answers: answers.current });
      return;
    }
    setChoice(null);
    setIndex(index + 1);
  };
  return (
    <Panel accent="cyan" className="study__panel">
      {index === 0 && <p className="muted">{t.quizIntro(questions.length)}</p>}
      <p className="caption" data-testid="study-progress">
        {t.question(index + 1, questions.length)}
      </p>
      <div className="study__progress" aria-hidden>
        <span style={{ width: `${(index / questions.length) * 100}%` }} />
      </div>
      <h2 className="study__question" data-testid="study-question" data-question={q.id}>
        {q.prompt}
      </h2>
      <div className="study__choices" role="radiogroup" aria-label={q.prompt}>
        {q.choices.map((c, i) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={choice === i}
            className={`study__choice ${choice === i ? 'is-on' : ''}`}
            data-testid={`study-choice-${i}`}
            onClick={() => setChoice(i)}
          >
            {c}
          </button>
        ))}
      </div>
      <Button disabled={choice === null || sent} data-testid="study-next" onClick={next}>
        {last ? t.submit : t.next}
      </Button>
    </Panel>
  );
}

function Tutorial() {
  const navigate = useNavigate();
  const done = loadDone().filter((id) => LESSONS.some((l) => l.id === id));
  const next = LESSONS.find((l) => !done.includes(l.id))?.id ?? 1;
  return (
    <Panel accent="cyan" className="study__panel">
      <p>{t.tutorialIntro}</p>
      <ol className="study__lessons">
        {LESSONS.map((l) => (
          <li key={l.id} data-testid={`study-tutorial-lesson-${l.id}`}>
            <span className="study__tick">{done.includes(l.id) ? '✓' : l.id}</span>
            {l.title}
          </li>
        ))}
      </ol>
      <p className="muted small">{t.lessonsDone(done.length, LESSONS.length)}</p>
      <div className="row wrap">
        <Button onClick={() => navigate(`/tutorial/${next}`)}>{t.openTutorial}</Button>
        <Button
          variant="secondary"
          data-testid="study-tutorial-done"
          onClick={() => send({ type: 'STUDY_TUTORIAL_DONE' })}
        >
          {t.tutorialDone}
        </Button>
      </div>
    </Panel>
  );
}

function Game() {
  const navigate = useNavigate();
  const [name] = usePlayerName();
  const play = (mode: 'SOLO' | 'TEAM') =>
    send({ type: 'BOT_GAME', mode, playerName: name, level: 'NORMAL' });
  return (
    <Panel accent="cyan" className="study__panel">
      <p>{t.gameIntro}</p>
      <div className="row wrap">
        <Button data-testid="study-game-SOLO" onClick={() => play('SOLO')}>
          {t.soloBot}
        </Button>
        <Button data-testid="study-game-TEAM" onClick={() => play('TEAM')}>
          {t.teamBot}
        </Button>
        <Button variant="secondary" onClick={() => navigate('/lobby')}>
          {t.lobby}
        </Button>
      </div>
      <p className="muted small">{t.gameWait}</p>
    </Panel>
  );
}

function Survey({ team }: { team: boolean }) {
  const items = t.likert.slice(0, team ? 10 : 8);
  const [likert, setLikert] = useState<(number | null)[]>(() => items.map(() => null));
  const [open, setOpen] = useState({ confusing: '', helped: '', comments: '' });
  const [sent, setSent] = useState(false);
  const complete = likert.every((v) => v !== null);
  return (
    <Panel accent="cyan" className="study__panel">
      <p className="muted small">{t.surveyIntro}</p>
      <ol className="study__likert">
        {items.map((text, i) => (
          <li key={text}>
            <span>{text}</span>
            <div className="study__scale" role="radiogroup" aria-label={text}>
              {[1, 2, 3, 4, 5].map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={likert[i] === v}
                  className={likert[i] === v ? 'is-on' : ''}
                  data-testid={`study-likert-${i + 1}-${v}`}
                  onClick={() => setLikert(likert.map((x, k) => (k === i ? v : x)))}
                >
                  {v}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      {(['confusing', 'helped', 'comments'] as const).map((k) => (
        <label key={k} className="field">
          <span className="caption">{t.open[k]}</span>
          <textarea
            rows={3}
            maxLength={1000}
            value={open[k]}
            data-testid={`study-open-${k}`}
            onChange={(e) => setOpen({ ...open, [k]: e.target.value })}
          />
        </label>
      ))}
      <Button
        disabled={!complete || sent}
        data-testid="study-survey-submit"
        onClick={() => {
          setSent(true);
          send({ type: 'STUDY_SURVEY', likert: likert as number[], open });
        }}
      >
        {t.send}
      </Button>
    </Panel>
  );
}

function Done({ result }: { result: NonNullable<StudyState['result']> }) {
  const mark = (ok: boolean) => (
    <span className={ok ? 'is-up' : 'is-down'} aria-label={ok ? 'correct' : 'wrong'}>
      {ok ? '✓' : '✗'}
    </span>
  );
  return (
    <Panel accent="gold" className="study__panel study__panel--wide">
      <h2>{t.thanks}</h2>
      <p className="muted">{t.thanksNote}</p>
      <div className="study__scores">
        <div>
          <span className="caption">{t.before}</span>
          <strong data-testid="study-score-pre">{t.score(result.pre, result.total)}</strong>
        </div>
        <div>
          <span className="caption">{t.after}</span>
          <strong data-testid="study-score-post">{t.score(result.post, result.total)}</strong>
        </div>
      </div>
      <table className="study__review" data-testid="study-review">
        <thead>
          <tr>
            <th>{t.reviewQuestion}</th>
            <th>{t.reviewCorrect}</th>
            <th>{t.reviewBefore}</th>
            <th>{t.reviewAfter}</th>
          </tr>
        </thead>
        <tbody>
          {result.review.map((r) => (
            <tr key={r.id}>
              <td>{r.prompt}</td>
              <td className="ket">{r.correct}</td>
              <td className="ket">
                {mark(r.preCorrect)} {r.pre}
              </td>
              <td className="ket">
                {mark(r.postCorrect)} {r.post}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

/** The user study inside the game (ui-spec §18, user-study.md §1). The server keeps the step. */
export function StudyScreen() {
  const study = useGame((s) => s.study);
  const [params] = useSearchParams();
  const fromUrl = (params.get('code') ?? '').trim().toUpperCase();
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    const code = studyCodeSchema.safeParse(fromUrl).success ? fromUrl : studyCode.get();
    if (code && study?.code !== code) {
      send({ type: 'STUDY_START', code });
      setAsked(true);
    }
    // Only on arrival: later STUDY_STATEs update the screen by themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromUrl]);

  const step = study ? STEPS.indexOf(study.stage) + 1 : 0;
  let body: React.ReactNode;
  if (!study) body = asked ? <p className="muted">{t.loading}</p> : <CodeForm initial={fromUrl} />;
  else if (study.stage === 'CONSENT') body = <Consent />;
  else if (study.stage === 'PRE' || study.stage === 'POST')
    body = <Quiz key={study.stage} test={study.stage} questions={study.questions} />;
  else if (study.stage === 'TUTORIAL') body = <Tutorial />;
  else if (study.stage === 'GAME') body = <Game />;
  else if (study.stage === 'SURVEY') body = <Survey team={study.gameMode === 'TEAM'} />;
  else if (study.result) body = <Done result={study.result} />;

  return (
    <main className="screen study">
      <header className="screen__header">
        <h1>{t.title}</h1>
      </header>
      {study && step > 0 && (
        <p className="caption study__head">
          {t.head(study.code, step, STEPS.length)} · {t.stages[study.stage]}
        </p>
      )}
      {body}
    </main>
  );
}
