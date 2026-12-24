import { Fragment } from 'react';
import { END_ZONE, sideOf, TURN_ORDER, type PlayerId, type Side } from '@qa/engine';
import type { Room } from '@qa/protocol';
import { CardFace } from '../../components/cards/card-face';
import { GateTag } from '../../components/cards/gate-card';
import { en } from '../../i18n/en';
import { fogLook } from '../../lib/fog-owner';
import { KET } from '../../lib/format';
import type { LogRow } from '../../lib/game-log';
import type { GameViewData } from '../../state/store';
import { EmoteBubble } from './emotes';

type Props = { room: Room; view: GameViewData; you: PlayerId | null };

const nameOf = (room: Room, p: PlayerId) => room.seats[p]?.name ?? p;

/**
 * ui-spec §7.0 score bar: per side its players, end zone and cards, then the score and the target.
 * Solo has one player per side, Team two.
 */
export function ScoreBar({ room, view, you }: Props) {
  const mode = view.config.mode;
  const side = (s: Side) => {
    const seats = TURN_ORDER[mode].filter((p) => sideOf(mode, p) === s);
    const on = view.phase === 'PLAYING' && seats.includes(view.turn);
    return (
      <div className={`solo-side solo-side--${s.toLowerCase()}`} data-active={on || undefined}>
        <span className="solo-side__seat">
          {s === 'BLUE' ? en.game.blue : en.game.red} · {seats.join(' + ')}
        </span>
        <span className="solo-side__names">
          {seats.map((p) => {
            const info = room.seats[p];
            const tags = [
              p === you ? en.room.you : null,
              info?.bot ? en.room.bot : null,
              info && !info.connected && !info.bot ? en.room.away : null,
            ].filter(Boolean);
            return (
              <span
                key={p}
                className="solo-side__name"
                data-testid={`player-chip-${p}`}
                data-active={(on && view.turn === p) || undefined}
              >
                <b title={`${p} ${nameOf(room, p)}`}>{nameOf(room, p)}</b>
                {tags.map((t) => (
                  <i key={t}>{t}</i>
                ))}
                <EmoteBubble seat={p} />
              </span>
            );
          })}
        </span>
        <span className="solo-side__zone">
          {en.game.zoneOf(KET[END_ZONE[s]]!)} ·{' '}
          {seats.map((p, i) => {
            const count = view.handCounts[p] ?? 0;
            // A hand this player cannot see is a count only: the server never sends its cards
            // (rules.md §9).
            const hidden = p !== you && !view.hands[p];
            return (
              <Fragment key={p}>
                {i > 0 && ' + '}
                <span
                  data-testid={hidden ? `opponent-count-${p}` : undefined}
                  data-count={count}
                  title={nameOf(room, p)}
                >
                  {count}
                </span>
              </Fragment>
            );
          })}{' '}
          {en.game.cardsWord(seats.reduce((n, p) => n + (view.handCounts[p] ?? 0), 0))}
        </span>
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

/**
 * Whose turn it is, in the middle of the top bar, and who comes next: a name in Solo, the whole
 * order in Team.
 */
export function TurnPill({ room, view, you }: Props) {
  const p = view.turn;
  const mode = view.config.mode;
  const order = TURN_ORDER[mode];
  const next = order[(order.indexOf(p) + 1) % order.length]!;
  return (
    <div className="solo-turn">
      <span className={`solo-turn__pill solo-turn__pill--${sideOf(mode, p).toLowerCase()}`}>
        <b data-testid="turn-active">
          {p} · {p === you ? en.game.yourTurn : en.game.turnOf(nameOf(room, p))}
        </b>
        {mode === 'SOLO' ? (
          <span>{en.game.next(next === you ? en.game.you : nameOf(room, next))}</span>
        ) : (
          <ol className="solo-turn__order" aria-label={en.game.turnOrder}>
            {order.map((x) => (
              <li
                key={x}
                className={`is-${sideOf(mode, x).toLowerCase()}`}
                aria-current={x === p ? 'step' : undefined}
                title={nameOf(room, x)}
              >
                {x}
              </li>
            ))}
          </ol>
        )}
      </span>
    </div>
  );
}

/** Team: the teammate's cards, small, beside the deck. Only teammates get them (rules.md §9). */
export function MateHand({ room, view, you }: Props) {
  const mate = TURN_ORDER[view.config.mode].find((p) => p !== you && view.hands[p]);
  if (!you || !mate) return null;
  const side = sideOf(view.config.mode, you);
  return (
    <div className="mate-hand">
      <span title={nameOf(room, mate)}>{en.game.handOf(nameOf(room, mate))}</span>
      <div className="mate-hand__cards" role="group" aria-label={en.game.mateHand}>
        {view.hands[mate]!.map((c) => (
          <span
            key={c.id}
            role="img"
            aria-label={en.cards[c.kind].name}
            title={en.cards[c.kind].name}
          >
            <CardFace kind={c.kind} side={side} caption={false} />
          </span>
        ))}
      </div>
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
        {fog && (
          <span className="solo-notes__fog">
            {en.game.inFog}
            {/* Team: whose partner shares the fog, in words and colour (rules.md §4.4). */}
            {view.fogOwner && (
              <b style={{ color: fogLook(view.fogOwner).color }}>{fogLook(view.fogOwner).label}</b>
            )}
          </span>
        )}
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
