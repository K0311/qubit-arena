import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { END_ZONE, sideOf, TURN_ORDER, type PlayerId, type Side } from '@qa/engine';
import type { Room } from '@qa/protocol';
import { MatchFigure, type Fighter } from '../components/character';
import { Button } from '../components/ui/button';
import { PageHead } from '../components/ui/page-head';
import { Panel } from '../components/ui/panel';
import { en } from '../i18n/en';
import { KET } from '../lib/format';
import { send } from '../net/connection';
import { usePlayerName } from '../state/player-name';
import { useGame } from '../state/store';
import { MatchSettings } from './match-settings';

type Seat = NonNullable<Room['seats'][PlayerId]>;

function SeatCard({
  p,
  side,
  seat,
  you,
  host,
  botLevel,
}: {
  p: PlayerId;
  side: Side;
  seat: Seat;
  you: boolean;
  host: boolean;
  botLevel: Room['botLevel'];
}) {
  // Tags stay lowercase words: tests and the e2e helpers find "you" and "bot" in this element.
  const tags = [
    you ? en.room.you : null,
    seat.host ? en.room.host : null,
    seat.bot ? `${en.room.bot} · ${en.botLevel[botLevel]}` : null,
    !seat.connected && !seat.bot ? en.room.away : null,
  ].filter((t): t is string => !!t);
  return (
    <div
      className={`seat-card seat-card--${side.toLowerCase()}`}
      data-testid={`seat-${p}`}
      data-ready={seat.ready}
    >
      <div
        className="seat-card__who"
        data-testid={`player-chip-${p}`}
        aria-label={`${side} ${p} ${seat.name}`}
      >
        <span className="seat-card__slot">
          {en.room.side[side]} · {p}
        </span>
        <span className="seat-card__name" title={seat.name}>
          {seat.name}
        </span>
        <span className={`seat-card__state ${seat.ready ? 'is-ready' : ''}`}>
          {seat.ready && <span aria-hidden="true">✓ </span>}
          {seat.ready ? en.room.ready : en.room.notReady}
        </span>
        <span className="seat-card__tags">
          {tags.map((t) => (
            <span key={t} className={`tag ${t === en.room.you ? 'tag--you' : ''}`}>
              {t}
            </span>
          ))}
        </span>
      </div>
      {host && seat.bot && (
        <button
          type="button"
          className="seat-card__remove"
          data-testid={`seat-${p}-remove-bot`}
          aria-label={en.room.removeBot(p)}
          title={en.room.removeBot(p)}
          onClick={() => send({ type: 'REMOVE_BOT', seat: p })}
        >
          ×
        </button>
      )}
    </div>
  );
}

function OpenSeat({ p, side, host }: { p: PlayerId; side: Side; host: boolean }) {
  return (
    <div className={`seat-card seat-card--${side.toLowerCase()}`} data-testid={`seat-${p}`}>
      <span className="seat-card__slot">
        {en.room.side[side]} · {p}
      </span>
      <span className="seat-card__name seat-card__name--open">{en.room.openSeat}</span>
      <div className="seat-card__actions">
        <Button
          size="small"
          data-testid={`seat-${p}-take`}
          onClick={() => send({ type: 'TAKE_SEAT', seat: p })}
        >
          {en.room.takeSeat}
        </Button>
        {host && (
          <Button
            variant="secondary"
            size="small"
            data-testid={`seat-${p}-add-bot`}
            title={en.room.addBotTitle(p)}
            onClick={() => send({ type: 'ADD_BOT', seat: p })}
          >
            {en.room.addBot}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Who sits where: the characters, one card per seat, then end zones and turn order. */
function Seats({ room, ids }: { room: Room; ids: PlayerId[] }) {
  const you = useGame((s) => s.you);
  // Only the host adds or removes bots, and only while the room waits (Bot Arena).
  const host = !!you?.host && room.status === 'WAITING';
  const team = (side: Side) =>
    ids
      .filter((p) => sideOf(room.mode, p) === side)
      .map((p): Fighter => {
        const seat = room.seats[p];
        if (!seat) return 'open';
        return seat.bot ? 'bot' : side === 'BLUE' ? 'blue' : 'red';
      });
  const zone = (side: Side) => (
    <span>
      <b className={`room-foot__${side.toLowerCase()}`}>{en.room.side[side]}</b> {en.room.endZone}{' '}
      {KET[END_ZONE[side]]}
    </span>
  );
  return (
    <Panel
      className="room-seats"
      title={en.room.seats(ids.filter((p) => room.seats[p]).length, ids.length)}
      aside={en.room.watching(room.spectators)}
    >
      <div className="room-seats__caption">
        <span>{en.room.figure}</span>
        <span>{en.room.openingRoll}</span>
      </div>
      <div className="room-seats__figure">
        {/* Red is reversed so that every character stands above its own card. */}
        <MatchFigure blue={team('BLUE')} red={team('RED').reverse()} field />
      </div>
      <div className={`room-seats__cards room-seats__cards--${room.mode.toLowerCase()}`}>
        {ids.map((p) => {
          const seat = room.seats[p];
          const side = sideOf(room.mode, p);
          return seat ? (
            <SeatCard
              key={p}
              p={p}
              side={side}
              seat={seat}
              you={you?.seat === p}
              host={host}
              botLevel={room.botLevel}
            />
          ) : (
            <OpenSeat key={p} p={p} side={side} host={host} />
          );
        })}
      </div>
      <div className="room-foot">
        {zone('BLUE')}
        <b>{en.room.vs}</b>
        {zone('RED')}
        <div className="room-foot__order">
          {en.room.turnOrder}
          {/* rules.md §6, read from the engine. */}
          <ol data-testid="room-turn-order">
            {TURN_ORDER[room.mode].map((p) => (
              <li key={p} data-seat={p}>
                {p}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Panel>
  );
}

function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="room-code">
      <span data-testid="room-code">
        <span className="room-code__label">{en.room.code}</span>{' '}
        <span className="room-code__value">{code}</span>
      </span>
      <Button
        size="small"
        data-testid="room-copy-code"
        title={en.room.copyTitle}
        onClick={() => {
          // Clipboard needs a secure context (https or localhost); on a LAN address it is
          // missing, and the code is still there to read.
          void navigator.clipboard?.writeText(code).then(
            () => setCopied(true),
            () => {},
          );
        }}
      >
        {copied ? en.room.copied : en.room.copy}
      </Button>
    </div>
  );
}

/** ui-spec §6 Room (waiting). */
export function RoomScreen() {
  const { code } = useParams();
  const navigate = useNavigate();
  const room = useGame((s) => s.room);
  const you = useGame((s) => s.you);
  const leftRoom = useGame((s) => s.leftRoom);
  const [name] = usePlayerName();

  if (!room || room.code !== code) {
    // Opened by link or after a server restart: offer to join instead of guessing.
    return (
      <main className="screen center">
        <Panel title={`${en.room.code} ${code ?? ''}`}>
          <div className="row">
            <Button
              onClick={() =>
                code && send({ type: 'JOIN_ROOM', code, role: 'PLAYER', playerName: name })
              }
            >
              {en.lobby.joinButton}
            </Button>
            <Button variant="secondary" onClick={() => navigate('/lobby')}>
              {en.common.back}
            </Button>
          </div>
        </Panel>
      </main>
    );
  }

  const ids = (Object.keys(room.seats) as PlayerId[]).sort();
  const ready = ids.filter((p) => room.seats[p]?.ready).length;
  const notReady = ids.filter((p) => room.seats[p] && !room.seats[p]?.ready);
  const open = ids.filter((p) => !room.seats[p]).length;
  const mySeat = you?.seat && you.seat !== 'SPECTATOR' ? you.seat : null;
  const meReady = mySeat ? !!room.seats[mySeat]?.ready : false;
  const allSet = open === 0 && notReady.length === 0;
  const status = allSet
    ? you?.host
      ? en.room.allReadyHost
      : en.room.allReadyGuest
    : en.room.waitingFor(
        notReady.map((p) => (p === mySeat ? `${en.room.you} (${p})` : p)),
        open,
      );

  const leave = () => {
    send({ type: 'LEAVE' });
    leftRoom();
    navigate('/lobby');
  };

  return (
    <main className="page room">
      <PageHead
        eyebrow={en.room.eyebrow}
        title={room.name}
        aside={
          <>
            <span className="page-tag">{en.modes[room.mode]}</span>
            <span className="page-tag">
              {room.visibility === 'PUBLIC' ? en.room.public : en.room.private}
            </span>
          </>
        }
        actions={
          <div className="room__actions">
            <CopyCode code={room.code} />
            <Button variant="secondary" onClick={leave} data-testid="room-leave">
              <span aria-hidden="true">← </span>
              {en.room.leave}
            </Button>
          </div>
        }
      />
      <div className="room__grid">
        <Seats room={room} ids={ids} />
        <MatchSettings
          config={room.settings}
          botLevel={room.botLevel}
          editable={!!you?.host}
          onChange={(settings) => send({ type: 'UPDATE_SETTINGS', settings })}
        >
          <div className="room-go">
            {you?.seat === 'SPECTATOR' && <p className="room-go__watching">{en.room.spectating}</p>}
            <p className={`room-go__status ${allSet ? 'is-set' : ''}`}>
              <span data-testid="room-ready-count">
                {ready} / {ids.length} {en.room.ready.toLowerCase()}
              </span>
              <span data-testid="room-status">{status}</span>
            </p>
            {mySeat && (
              <Button
                variant={meReady ? 'secondary' : 'primary'}
                className={meReady ? 'room-go__cancel' : ''}
                data-testid="room-ready"
                onClick={() => send({ type: 'READY', ready: !meReady })}
              >
                {meReady ? en.room.notReadyButton : en.room.readyButton}
              </Button>
            )}
            {you?.host && (
              <Button
                data-testid="room-start"
                disabled={!allSet}
                onClick={() => send({ type: 'START_GAME' })}
              >
                {en.room.start}
              </Button>
            )}
          </div>
        </MatchSettings>
      </div>
    </main>
  );
}
