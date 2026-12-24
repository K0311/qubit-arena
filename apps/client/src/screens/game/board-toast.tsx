import { useEffect, useState, type MutableRefObject } from 'react';
import { END_ZONE } from '@qa/engine';
import { en } from '../../i18n/en';
import type { AnimationPlayer } from '../../lib/anim/player';
import type { Step } from '../../lib/anim/timeline';
import { KET } from '../../lib/format';
import { sideName } from '../../lib/game-log';

export const BOARD_TOAST_MS = 1600;

export type Toast = {
  tone: 'ket' | 'blue' | 'red';
  title: string;
  aside: string;
  big: string;
  sub: string;
};

/** The two moments worth a card in the middle of the board; every other step has none. */
export function toastFor(step: Step): Toast | null {
  const t = en.boardToast;
  if (step.kind === 'measure') {
    const ket = KET[step.to]!;
    // Measuring a pole changes nothing (rules.md: failed punt); from the fog the partner goes too.
    const [aside, sub] =
      step.from === step.to
        ? [t.failedPunt, t.failedPuntText(ket)]
        : [t.result, step.from === 'CENTER' ? t.fromFog(ket) : t.collapsed(ket)];
    return { tone: 'ket', title: t.measure, aside, big: ket, sub };
  }
  if (step.kind === 'touchdown') {
    const side = sideName(step.side);
    return {
      tone: step.side === 'BLUE' ? 'blue' : 'red',
      title: t.touchdown,
      aside: '',
      big: `${side} +1`,
      sub: t.touchdownText(KET[END_ZONE[step.side]]!, side),
    };
  }
  return null;
}

/**
 * Result cards over the board (ui-spec §13). They follow the animation: a measurement shows its
 * card once the ball has landed, and the next card played takes it away, so it never covers a
 * move. `until` tells the "Your turn" toast how long to wait. Hidden from screen readers, because
 * the banner already announces the same event.
 */
export function BoardToast({
  player,
  until,
}: {
  player: AnimationPlayer;
  until: MutableRefObject<number>;
}) {
  const [toast, setToast] = useState<Toast | null>(null);
  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    const clear = () => {
      timers.forEach(clearTimeout);
      timers = [];
    };
    const off = player.onStart((step, durMs) => {
      // The kickoff after a touchdown keeps the touchdown's card.
      if (step.kind === 'kickoff') return;
      clear();
      const next = toastFor(step);
      const wait = step.kind === 'measure' ? durMs : 0;
      if (next) until.current = performance.now() + wait + BOARD_TOAST_MS;
      // onStart can run while React renders the board, so state changes wait a tick.
      timers.push(setTimeout(() => setToast(null)));
      if (next)
        timers.push(
          setTimeout(() => setToast(next), wait),
          setTimeout(() => setToast(null), wait + BOARD_TOAST_MS),
        );
    });
    return () => {
      off();
      clear();
    };
  }, [player, until]);

  if (!toast) return null;
  return (
    <div className="board-toast panel" aria-hidden="true" data-testid="board-toast">
      <div className="panel__head">
        <span className="panel__title">{toast.title}</span>
        <span className="panel__aside">{toast.aside}</span>
      </div>
      <strong className={`board-toast__big board-toast__big--${toast.tone}`}>{toast.big}</strong>
      <p>{toast.sub}</p>
    </div>
  );
}
