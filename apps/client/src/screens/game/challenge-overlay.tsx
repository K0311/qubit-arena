import { useEffect, useRef, useState } from 'react';
import { sideOf, type GameEvent, type Mode, type PlayerId, type Side } from '@qa/engine';
import type { Room } from '@qa/protocol';
import { PanelHead } from '../../components/ui/panel';
import { en } from '../../i18n/en';
import { seatAndName } from '../../lib/format';
import { sideName } from '../../lib/game-log';
import { send } from '../../net/connection';
import { matchStats } from '../../lib/match-stats';
import type { GameViewData } from '../../state/store';

type Question = { id: string; prompt: string; choices: readonly string[] };
type ResultEvent = Extract<GameEvent, { type: 'CHALLENGE_RESULT' }>;
export type Reveal = { question: Question; result: ResultEvent };

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
export const REVEAL_MS = 3000;
/** Longer choices than this do not fit half the window on one line. */
const LONG_CHOICE = 24;

/**
 * Remembers each question while it is on screen, so the correct answer can be shown for 3 s
 * after the server has already moved on to the next question or ended the game (ui-spec §9).
 */
export function useChallengeReveal(view: GameViewData | null): Reveal | null {
  const shown = useRef<Question | null>(view?.challenge?.question ?? null);
  const seen = useRef(view?.log.length ?? 0);
  const [reveal, setReveal] = useState<Reveal | null>(null);

  useEffect(() => {
    if (!view) return;
    const fresh = view.log.slice(seen.current);
    seen.current = view.log.length;
    const result = [...fresh]
      .reverse()
      .find((e): e is ResultEvent => e.type === 'CHALLENGE_RESULT');
    const before = shown.current;
    if (result && before && before.id === result.questionId)
      setReveal({ question: before, result });
    shown.current = view.challenge?.question ?? null;
  }, [view]);

  useEffect(() => {
    if (!reveal) return;
    const id = setTimeout(() => setReveal(null), REVEAL_MS);
    return () => clearTimeout(id);
  }, [reveal]);

  return reveal;
}

/**
 * Who submitted for each side (from CHALLENGE_ANSWERED events): on the current question, or,
 * while a result is revealed, on the question that result belongs to.
 */
function submitters(
  log: readonly GameEvent[],
  revealing: boolean,
): Partial<Record<Side, PlayerId>> {
  const out: Partial<Record<Side, PlayerId>> = {};
  let skip = revealing;
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i]!;
    if (e.type === 'CHALLENGE_RESULT' && skip) {
      skip = false;
      continue;
    }
    if (skip) continue;
    if (e.type === 'CHALLENGE_RESULT' || e.type === 'CHALLENGE_STARTED') break;
    if (e.type === 'CHALLENGE_ANSWERED') out[e.side] ??= e.player;
  }
  return out;
}

function SideStatus({
  side,
  mode,
  room,
  points,
  answered,
  by,
}: {
  side: Side;
  mode: Mode;
  room: Room;
  points: number;
  answered: boolean;
  by: PlayerId | undefined;
}) {
  const seats = (Object.keys(room.seats) as PlayerId[]).filter((p) => sideOf(mode, p) === side);
  const t = en.challenge;
  return (
    <section className={`ch-side ch-side--${side === 'BLUE' ? 'blue' : 'red'}`}>
      <h3>{sideName(side)}</h3>
      <span className="ch-side__points" title={t.points}>
        {points}
      </span>
      <p className="ch-side__players">
        {seats.map((p) => seatAndName(p, room.seats[p]?.name)).join(' · ')}
      </p>
      <p
        className={`ch-side__status${answered ? ' is-done' : ''}`}
        data-testid={`challenge-status-${side}`}
      >
        {answered ? t.submitted(by ?? side) : t.answering}
      </p>
    </section>
  );
}

/** ui-spec §9 Quantum Challenge overlay. Questions arrive one at a time from the server. */
export function ChallengeOverlay({
  view,
  room,
  reveal,
}: {
  view: GameViewData;
  room: Room;
  reveal: Reveal | null;
}) {
  const t = en.challenge;
  const ch = view.challenge;
  const mode = view.config.mode;
  const you = view.viewer === 'SPECTATOR' ? null : view.viewer;
  const mySide = you ? sideOf(mode, you) : null;
  const [picked, setPicked] = useState<{ id: string; choice: number } | null>(null);

  const question = reveal?.question ?? ch?.question;
  if (!question) return null;
  const index = reveal
    ? ch
      ? ch.index - 1
      : view.log.filter((e) => e.type === 'CHALLENGE_RESULT').length - 1
    : ch!.index;
  const total = view.config.challengeQuestions;
  const sudden = index >= total;
  // While revealing, both sides have answered the question on screen.
  const answered = reveal ? { BLUE: true, RED: true } : (ch?.answered ?? { BLUE: true, RED: true });
  const sideChoice = reveal
    ? undefined
    : (ch?.sideChoice ?? (picked?.id === question.id ? picked.choice : undefined));
  const myDone = mySide ? answered[mySide] && !reveal : true;
  const by = submitters(view.log, !!reveal);
  // After the last question the view has no challenge any more; the log still has every result.
  const scores = ch?.scores ?? matchStats(view.log).challenge ?? { BLUE: 0, RED: 0 };
  const timeUp = view.log.some((e) => e.type === 'TIME_UP');

  const choose = (i: number) => {
    if (!mySide || reveal || answered[mySide]) return;
    setPicked({ id: question.id, choice: i });
    send({ type: 'CHALLENGE_ANSWER', questionId: question.id, choice: i });
  };

  // The pips: who got each finished question right. The question on screen is the current one, so
  // while its answer is revealed its own result is left out.
  const results = view.log
    .filter((e): e is ResultEvent => e.type === 'CHALLENGE_RESULT')
    .slice(0, index);
  const long = question.choices.some((c) => c.length > LONG_CHOICE);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={t.title}>
      <div className="ch panel">
        <PanelHead title={t.title} aside={t.tie(view.score.BLUE, view.score.RED)} />
        <p className="ch__reason">
          {t.reason(timeUp ? t.timeUp : t.noCards, view.score.BLUE, view.score.RED, total)}
        </p>
        <span className="ch__number">
          {sudden ? t.suddenDeath : t.questionOf(index + 1, total)}
        </span>
        <p className="ch__prompt">{question.prompt}</p>
        <div className={`ch__choices${long ? ' ch__choices--long' : ''}`}>
          {question.choices.map((text, i) => {
            const correct = reveal && reveal.result.correctChoice === i;
            const mine = sideChoice === i;
            return (
              <button
                key={i}
                type="button"
                className={`ch__choice${mine ? ' is-mine' : ''}${correct ? ' is-correct' : ''}`}
                data-testid={`challenge-option-${i}`}
                disabled={!mySide || !!reveal || myDone}
                onClick={() => choose(i)}
              >
                <span className="ch__letter">{LETTERS[i]}</span>
                <span className="ch__text">{text}</span>
                {mine && (
                  <span className="ch__mine">{mode === 'TEAM' ? t.teamAnswer : t.yourAnswer}</span>
                )}
              </button>
            );
          })}
        </div>
        {reveal ? (
          <p className="ch__explain" data-testid="challenge-explanation">
            <b>
              {t.correctIs(LETTERS[reveal.result.correctChoice]!)} ·{' '}
              {reveal.result.correct.BLUE ? '✓' : '✗'} {sideName('BLUE')} ·{' '}
              {reveal.result.correct.RED ? '✓' : '✗'} {sideName('RED')}
            </b>
            <br />
            {reveal.result.explanation}
          </p>
        ) : (
          !mySide && <p className="ch__foot">{t.watching}</p>
        )}
        <div className="ch__sides">
          {(['BLUE', 'RED'] as const).map((side) => (
            <SideStatus
              key={side}
              side={side}
              mode={mode}
              room={room}
              points={scores[side]}
              answered={answered[side]}
              by={by[side]}
            />
          ))}
        </div>
        <ol className="ch__pips" aria-label={t.progress}>
          {Array.from({ length: Math.max(total, index + 1) }, (_, i) => {
            const r = results[i]?.correct;
            const who = !r
              ? ''
              : r.BLUE && r.RED
                ? 'both'
                : r.BLUE
                  ? 'blue'
                  : r.RED
                    ? 'red'
                    : 'none';
            return (
              <li
                key={i}
                className={i === index ? 'is-current' : who && `is-${who}`}
                aria-current={i === index ? 'step' : undefined}
                aria-label={r ? t.pip(i + 1, r.BLUE, r.RED) : t.questionOf(i + 1, total)}
              />
            );
          })}
        </ol>
        <p className="ch__foot">
          {mode === 'TEAM' && `${t.teamNote} `}
          {t.scoring}
        </p>
      </div>
    </div>
  );
}
