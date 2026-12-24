import { END_ZONE, sideOf, TURN_ORDER, type PlayerId, type Side } from '@qa/engine';
import type { Room } from '@qa/protocol';
import { GateTag } from '../../components/cards/gate-card';
import { en } from '../../i18n/en';
import { KET } from '../../lib/format';
import type { LogRow } from '../../lib/game-log';
import type { GameViewData } from '../../state/store';
import { EmoteBubble } from './emotes';

type Props = { room: Room; view: GameViewData; you: PlayerId | null };

const nameOf = (room: Room, p: PlayerId) => room.seats[p]?.name ?? p;

/** ui-spec §7.1 Solo score bar: both players, their end zones and cards, the score, the target. */
export function SoloScore({ room, view, you }: Props) {
  const side = (s: Side) => {
    const p = TURN_ORDER.SOLO.find((x) => sideOf('SOLO', x) === s)!;
    const info = room.seats[p];
    const count = view.handCounts[p] ?? 0;
    const tags = [
      p === you ? en.room.you : null,
      info?.bot ? en.room.bot : null,
      info && !info.connected && !info.bot ? en.room.away : null,
    ].filter(Boolean);
    return (
      <div
        className={`solo-side solo-side--${s.toLowerCase()}`}
        data-testid={`player-chip-${p}`}
        data-active={(view.turn === p && view.phase === 'PLAYING') || undefined}
      >
        <span className="solo-side__seat">
          {s === 'BLUE' ? en.game.blue : en.game.red} · {p}
        </span>
        <span className="solo-side__name">
          <b title={nameOf(room, p)}>{nameOf(room, p)}</b>
          {tags.map((t) => (
            <i key={t}>{t}</i>
          ))}
        </span>
        {/* Opponents' hands are a count only: the server never sends their cards (rules.md §9). */}
        <span
          className="solo-side__zone"
          data-testid={p === you ? undefined : `opponent-count-${p}`}
          data-count={count}
        >
          {en.game.zoneOf(KET[END_ZONE[s]]!)} · {en.game.cards(count)}
        </span>
        <EmoteBubble seat={p} />
      </div>
    );
  };
  const points = (s: Side) => (
    <span
      key={`${s}-${view.score[s]}`}
      className="solo-score__points"
      data-testid={s === 'BLUE' ? 'score-blue' : 'score-red'}
    >
      {view.score[s]}
    </span>
  );
  return (
    <div className="solo-score">
      {side('BLUE')}
      {points('BLUE')}
      <span className="solo-score__colon" aria-hidden="true">
        :
      </span>
      {points('RED')}
      {side('RED')}
      <span className="solo-score__target">
        {en.game.firstTo}
        <b>{view.config.targetScore}</b>
      </span>
    </div>
  );
}

/** Whose turn it is, in the middle of the top bar. */
export function TurnPill({ room, view, you }: Props) {
  const p = view.turn;
  const next = TURN_ORDER.SOLO.find((x) => x !== p)!;
  return (
    <div className="solo-turn">
      <span className={`solo-turn__pill solo-turn__pill--${sideOf('SOLO', p).toLowerCase()}`}>
        <b data-testid="turn-active">
          {p} · {p === you ? en.game.yourTurn : en.game.turnOf(nameOf(room, p))}
        </b>
        <span>{en.game.next(next === you ? en.game.you : nameOf(room, next))}</span>
      </span>
    </div>
  );
}

/** The words at the bottom of the board: the last card played, and the fog. */
export function BoardCaptions({
  rows,
  room,
  view,
  you,
  figure,
}: Props & { rows: readonly LogRow[]; figure: boolean }) {
  const last = rows.filter((r) => r.kind === 'card').at(-1);
  const fog = view.ball === 'FOG';
  return (
    <>
      {figure && (
        <p className="solo-fig">
          {fog
            ? en.game.figFog
            : en.game.figBall(KET[view.ball]!, KET[END_ZONE.BLUE]!, KET[END_ZONE.RED]!)}
        </p>
      )}
      <div className="solo-notes">
        {fog && <span className="solo-notes__fog">{en.game.inFog}</span>}
        {last?.seat && last.card && (
          <span className="solo-notes__last">
            {en.game.lastPlayed(last.seat === you ? en.game.you : nameOf(room, last.seat))}
            <GateTag kind={last.card} />
            <span className="ket">{last.result}</span>
          </span>
        )}
      </div>
    </>
  );
}
