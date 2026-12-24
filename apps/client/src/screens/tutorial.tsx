import { PanelHead } from '../components/ui/panel';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { Button } from '../components/ui/button';
import { en } from '../i18n/en';
import { CARD_LABEL } from '../lib/format';
import { previewMove } from '../lib/preview';
import {
  isUnlocked,
  LESSONS,
  lessonCopy,
  lessonStep,
  loadDone,
  markDone,
  type LessonCopy,
} from '../lib/tutorial-lessons';
import { useReduceMotion } from '../lib/use-reduce-motion';
import { send } from '../net/connection';
import { usePlayerName } from '../state/player-name';
import { useGame } from '../state/store';
import { GameScreen } from './game/game-screen';
import './tutorial.css';

/** First lesson not done yet, or lesson 1 when all are done. */
const nextLesson = (done: readonly number[]): number =>
  LESSONS.find((l) => !done.includes(l.id))?.id ?? 1;

function LessonList({ current, done }: { current: number; done: readonly number[] }) {
  const navigate = useNavigate();
  return (
    <nav className="tutorial-lessons panel" aria-label={en.tutorial.lessons}>
      <PanelHead
        title={en.tutorial.lessons}
        aside={en.tutorial.lessonsDone(done.length, LESSONS.length)}
      />
      <ol>
        {LESSONS.map((l) => {
          const open = isUnlocked(l.id, done);
          const state =
            l.id === current ? 'current' : done.includes(l.id) ? 'done' : open ? 'open' : 'locked';
          return (
            <li key={l.id}>
              <button
                type="button"
                className={`tutorial-lesson is-${state}`}
                disabled={!open || l.id === current}
                aria-current={l.id === current ? 'step' : undefined}
                onClick={() => navigate(`/tutorial/${l.id}`)}
                data-testid={`lesson-item-${l.id}`}
              >
                <span className="tutorial-lesson__num">
                  {done.includes(l.id) ? '✓' : state === 'locked' ? '🔒' : l.id}
                </span>
                <span>{l.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Goals({ lesson, step }: { lesson: LessonCopy; step: number }) {
  const total = lesson.steps.length;
  const doneCount = Math.min(step, total);
  // Long lessons have more goals than fit: keep the current one in view.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = list.current;
    const row = el?.children[Math.min(step, total - 1)] as HTMLElement | undefined;
    if (el && row) el.scrollTop = row.offsetTop - el.offsetTop;
  }, [step, total]);
  return (
    <section className="tutorial-goals panel" aria-label={en.tutorial.goals}>
      <PanelHead title={en.tutorial.goals} aside={en.tutorial.goalsCount(total)} />
      <div className="tutorial-count">
        <div
          className="tutorial-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={doneCount}
          data-testid="tutorial-progress"
        >
          <span style={{ width: `${(100 * doneCount) / total}%` }} />
        </div>
        <span className="num">
          {doneCount} / {total}
        </span>
      </div>
      <ul ref={list}>
        {lesson.steps.map((s, i) => (
          <li
            key={i}
            className={i < step ? 'is-done' : i === step ? 'is-current' : ''}
            data-testid={`tutorial-goal-${i}`}
            data-done={i < step}
          >
            <span aria-hidden="true">{i < step ? '✓' : '○'}</span>
            {s.goal}
          </li>
        ))}
      </ul>
    </section>
  );
}

type Phase = 'intro' | 'play';

/** ui-spec §11 tutorial: five lessons against the tutorial bot, one coach step at a time. */
export function TutorialScreen() {
  const params = useParams();
  const navigate = useNavigate();
  const [name] = usePlayerName();
  const [done, setDone] = useState(loadDone);
  const room = useGame((s) => s.room);
  const view = useGame((s) => s.view);
  const leftRoom = useGame((s) => s.leftRoom);
  const [phase, setPhase] = useState<Phase>('intro');
  const asked = useRef<number | null>(null);
  const hint = useRef<HTMLDivElement>(null);
  const reduce = useReduceMotion();

  const id = Number(params.lesson);
  const lesson = lessonCopy(id);
  const valid = !!lesson && isUnlocked(id, done);

  // One tutorial room per lesson; the server starts it at once (TUTORIAL message).
  useEffect(() => {
    if (!valid || asked.current === id) return;
    asked.current = id;
    send({ type: 'TUTORIAL', lesson: id, playerName: name });
  }, [valid, id, name]);

  // Leaving the tutorial screen leaves its room, so no tutorial game waits in the background.
  useEffect(
    () => () => {
      if (useGame.getState().room?.tutorial) {
        send({ type: 'LEAVE' });
        useGame.getState().leftRoom();
      }
    },
    [],
  );

  const ours = room?.tutorial === id && view;
  const step = ours ? lessonStep(view.log) : 0;
  const finished = !!lesson && step >= lesson.steps.length;

  useEffect(() => {
    if (!finished) return;
    markDone(id);
    setDone(loadDone());
  }, [finished, id]);

  if (!params.lesson) return <Navigate to={`/tutorial/${nextLesson(done)}`} replace />;
  if (!valid || !lesson) return <Navigate to={`/tutorial/${nextLesson(done)}`} replace />;

  const current = lesson.steps[step];
  const requiredKind = phase === 'play' && !finished && current ? current.card : null;
  // Where the coached card takes the ball; the board highlights the same dome (#47). The learner
  // is always P1, Blue.
  const target =
    requiredKind && ours && view.phase === 'PLAYING' && view.turn === 'P1'
      ? previewMove(view.qubits, requiredKind, 'BLUE')
      : null;
  const isLast = id === LESSONS[LESSONS.length - 1]!.id;

  const coach = (
    <aside className="tutorial-coach panel" role="status" data-testid="tutorial-coach">
      <PanelHead title={`${en.tutorial.lesson(id)} · ${lesson.title}`} aside={en.tutorial.coach} />
      {phase === 'intro' ? (
        <>
          <p>{lesson.intro}</p>
          <Button size="small" onClick={() => setPhase('play')} data-testid="tutorial-start">
            {en.tutorial.start}
          </Button>
        </>
      ) : finished ? (
        <>
          <p data-testid="tutorial-complete">
            <b>{en.tutorial.complete}</b> {lesson.outro}
          </p>
          <div className="row">
            {isLast ? (
              <Button size="small" onClick={() => navigate('/play')} data-testid="tutorial-next">
                {en.tutorial.playBot}
              </Button>
            ) : (
              <Button
                size="small"
                onClick={() => navigate(`/tutorial/${id + 1}`)}
                data-testid="tutorial-next"
              >
                {en.tutorial.next}
              </Button>
            )}
            <Button size="small" variant="secondary" onClick={() => navigate('/')}>
              {en.tutorial.menu}
            </Button>
          </div>
        </>
      ) : (
        current && (
          <>
            <p>{current.text}</p>
            <div className="tutorial-coach__hint" ref={hint}>
              <span className="tutorial-coach__card ket" data-testid="tutorial-card">
                {en.tutorial.playThis(CARD_LABEL[current.card])}
              </span>
              {target && (
                <span className="tutorial-coach__target ket" data-testid="tutorial-target">
                  {target.targets.length > 0 ? en.tutorial.watch(target.line) : target.line}
                </span>
              )}
            </div>
          </>
        )
      )}
    </aside>
  );

  return (
    <GameScreen
      tutorial={{
        left: <LessonList current={id} done={done} />,
        right: <Goals lesson={lesson} step={step} />,
        coach,
        requiredKind,
        statePanel: lesson.statePanel,
        onWrongCard: () => {
          // A wrong card shakes the instruction (jsdom has no animate).
          if (!reduce)
            hint.current?.animate?.(
              {
                transform: [
                  'none',
                  'translateX(-4px)',
                  'translateX(4px)',
                  'translateX(-4px)',
                  'none',
                ],
              },
              400,
            );
        },
        onLeave: () => {
          send({ type: 'LEAVE' });
          leftRoom();
          navigate('/');
        },
      }}
    />
  );
}
