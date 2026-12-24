import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { Mode } from '@qa/engine';
import type { RoomSummary } from '@qa/protocol';
import { roomPath } from '../components/in-room-bar';
import { MatchFigure, WaitingRing } from '../components/character';
import { Button } from '../components/ui/button';
import { SkeletonRows } from '../components/ui/loader';
import { PageHead } from '../components/ui/page-head';
import { Panel } from '../components/ui/panel';
import { en } from '../i18n/en';
import { minutesSeconds } from '../lib/format';
import { send } from '../net/connection';
import { usePlayerName } from '../state/player-name';
import { useGame } from '../state/store';

type Filter = 'all' | 'solo' | 'team';
const LIST_EVERY_MS = 3000;

const toMode = (f: Filter): Mode | undefined =>
  f === 'solo' ? 'SOLO' : f === 'team' ? 'TEAM' : undefined;

/**
 * One dot per seat, filled for each player in the room. The room list only carries a count
 * (protocol RoomSummary), so the dots do not claim which team a player sits on.
 */
function SeatDots({ filled, seats }: { filled: number; seats: number }) {
  return (
    <span className="seat-dots" aria-label={`${filled} / ${seats}`}>
      {Array.from({ length: seats }, (_, i) => (
        <i key={i} className={`seat-dot ${i < filled ? 'is-on' : ''}`} />
      ))}
      <span>
        {filled}/{seats}
      </span>
    </span>
  );
}

function RoomRow({ r, showMode }: { r: RoomSummary; showMode: boolean }) {
  const [name] = usePlayerName();
  const mine = useGame((s) => s.room);
  const navigate = useNavigate();
  const open = r.status === 'WAITING' && r.players < r.seats;
  // Our own room shows up in the list after the browser's Back button; joining it again only
  // earns an error, so the button takes the player back to it instead.
  const isMine = mine?.code === r.code;
  const enter = (role: 'PLAYER' | 'SPECTATOR') =>
    send({ type: 'JOIN_ROOM', code: r.code, role, playerName: name });
  const facts = [
    r.code,
    ...(showMode ? [en.modes[r.mode]] : []),
    en.lobby.match(r.settings.targetScore, minutesSeconds(r.settings.timeLimitMs)),
    r.status === 'WAITING' ? en.lobby.waiting : en.lobby.playing,
  ];
  return (
    <li className="lobby-room" data-testid={`room-row-${r.code}`}>
      <div className="lobby-room__name">
        <strong title={r.name}>{r.name}</strong>
        <span>{facts.join(' · ')}</span>
      </div>
      <SeatDots filled={r.players} seats={r.seats} />
      <div className="lobby-room__buttons">
        {isMine ? (
          <Button
            size="small"
            data-testid={`room-row-${r.code}-join`}
            onClick={() => navigate(roomPath(mine.code, mine.status))}
          >
            {mine.status === 'WAITING' ? en.lobby.backToRoom : en.lobby.backToGame}
          </Button>
        ) : (
          <>
            {open && (
              <Button
                size="small"
                variant="secondary"
                data-testid={`room-row-${r.code}-watch`}
                onClick={() => enter('SPECTATOR')}
              >
                {en.lobby.watch}
              </Button>
            )}
            <Button
              size="small"
              variant={open ? 'primary' : 'secondary'}
              data-testid={`room-row-${r.code}-join`}
              onClick={() => enter(open ? 'PLAYER' : 'SPECTATOR')}
            >
              {open ? en.lobby.join : en.lobby.watch}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

function RoomList({ filter, rooms }: { filter: Filter; rooms: RoomSummary[] | null }) {
  const status = useGame((s) => s.status);

  // The server has no lobby push yet, so ask again every few seconds while the list is open.
  useEffect(() => {
    if (status !== 'open') return;
    const mode = toMode(filter);
    const ask = () => send(mode ? { type: 'LIST_ROOMS', mode } : { type: 'LIST_ROOMS' });
    ask();
    const t = setInterval(ask, LIST_EVERY_MS);
    return () => clearInterval(t);
  }, [filter, status]);

  if (!rooms) return <SkeletonRows />;
  if (rooms.length === 0) {
    return (
      <div className="lobby-empty" data-testid="lobby-empty">
        <p className="lobby-empty__caption" aria-hidden="true">
          {en.lobby.emptyFigure}
        </p>
        <div className="lobby-empty__figure">
          <WaitingRing />
        </div>
        <h2>{en.lobby.emptyTitle}</h2>
        <p>{en.lobby.emptyBody}</p>
      </div>
    );
  }
  return (
    <div className="lobby-rooms__list">
      <div className="lobby-room lobby-room--head" aria-hidden="true">
        <span>{en.lobby.room}</span>
        <span>{en.lobby.players}</span>
        <span />
      </div>
      <ul className="lobby-rooms__rows" data-testid="room-list">
        {rooms.map((r) => (
          <RoomRow key={r.code} r={r} showMode={filter === 'all'} />
        ))}
      </ul>
    </div>
  );
}

/** One mode: its figure and a button. Without a chosen mode: one button for each. */
function QuickMatch({ locked }: { locked: Mode | undefined }) {
  const [name] = usePlayerName();
  const start = (mode: Mode, label: string) => (
    <Button
      key={mode}
      data-testid={`lobby-quick-${mode.toLowerCase()}`}
      onClick={() => send({ type: 'QUICK_MATCH', mode, playerName: name })}
    >
      {label}
    </Button>
  );
  if (!locked) {
    return (
      <Panel title={en.lobby.quick}>
        <div className="quick__both">
          {(['SOLO', 'TEAM'] as const).map((m) => start(m, en.modes[m]))}
        </div>
      </Panel>
    );
  }
  const solo = locked === 'SOLO';
  return (
    <Panel title={en.lobby.quick} aside={solo ? en.lobby.soloPlayers : en.lobby.teamPlayers}>
      <div className="quick__figure">
        <MatchFigure
          blue={solo ? ['blue'] : ['blue', 'blue']}
          red={solo ? ['red'] : ['red', 'red']}
        />
      </div>
      <div className="quick__row">
        <p className="quick__title">{en.modes[locked]}</p>
        <span>{en.lobby.quickWho[locked]}</span>
      </div>
      {start(locked, en.lobby.quick)}
    </Panel>
  );
}

/**
 * `locked` is the mode picked on the mode select screen. The player already chose it there, so
 * the lobby does not ask again: only that quick match tile, and no mode switch when creating.
 */
function SidePanels({ locked }: { locked: Mode | undefined }) {
  const [name] = usePlayerName();
  const [picked, setPicked] = useState<Mode>('SOLO');
  const mode = locked ?? picked;
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [roomName, setRoomName] = useState(en.lobby.defaultRoomName(name).slice(0, 40));
  const [code, setCode] = useState('');

  return (
    <div className="lobby__side">
      <QuickMatch locked={locked} />

      <Panel title={en.lobby.create}>
        <form
          className="lobby-create"
          onSubmit={(e) => {
            e.preventDefault();
            send({
              type: 'CREATE_ROOM',
              mode,
              visibility,
              name: roomName.trim() || en.lobby.defaultRoomName(name),
              playerName: name,
            });
          }}
        >
          {!locked && (
            <div className="segmented" role="radiogroup" aria-label={en.lobby.modeCol}>
              {(['SOLO', 'TEAM'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  className={mode === m ? 'is-on' : ''}
                  onClick={() => setPicked(m)}
                >
                  {en.modes[m]}
                </button>
              ))}
            </div>
          )}
          <div className="lobby-create__row">
            <label htmlFor="room-name">{en.lobby.roomName}</label>
            <div className="segmented" role="radiogroup" aria-label="Visibility">
              {(['PUBLIC', 'PRIVATE'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={visibility === v}
                  className={visibility === v ? 'is-on' : ''}
                  onClick={() => setVisibility(v)}
                >
                  {v === 'PUBLIC' ? en.lobby.public : en.lobby.private}
                </button>
              ))}
            </div>
          </div>
          <input
            id="room-name"
            value={roomName}
            maxLength={40}
            onChange={(e) => setRoomName(e.target.value)}
            data-testid="lobby-room-name"
          />
          <Button type="submit" data-testid="lobby-create">
            {en.lobby.createButton}
          </Button>
        </form>
      </Panel>

      <Panel title={en.lobby.joinByCode}>
        <form
          className="lobby-join"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = code.trim().toUpperCase();
            if (clean) send({ type: 'JOIN_ROOM', code: clean, role: 'PLAYER', playerName: name });
          }}
        >
          <input
            aria-label={en.lobby.joinByCode}
            placeholder={en.lobby.codePlaceholder}
            value={code}
            maxLength={13}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            data-testid="lobby-code"
          />
          <Button type="submit">{en.lobby.joinButton}</Button>
        </form>
      </Panel>
    </div>
  );
}

/** ui-spec §5 Lobby. */
export function Lobby() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const rooms = useGame((s) => s.roomList);
  const raw = params.get('mode');
  const filter: Filter = raw === 'solo' || raw === 'team' ? raw : 'all';
  const locked = toMode(filter);
  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: en.lobby.all },
    { id: 'solo', label: en.lobby.solo },
    { id: 'team', label: en.lobby.team },
  ];
  return (
    <main className="page lobby">
      <PageHead
        eyebrow={en.lobby.eyebrow}
        title={en.lobby.title}
        aside={
          locked && (
            <span className="lobby__mode" data-testid="lobby-mode">
              {en.modes[locked]}
            </span>
          )
        }
        onBack={() => navigate('/play')}
      />
      <div className="lobby__grid">
        <Panel
          className="lobby-rooms"
          title={
            <>
              {en.lobby.rooms} · <span data-testid="lobby-room-count">{rooms?.length ?? 0}</span>
            </>
          }
          aside={
            <>
              <i className="live-dot" aria-hidden="true" />
              {en.lobby.live}
            </>
          }
        >
          {!locked && (
            <div className="segmented" role="tablist">
              {filters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.id}
                  className={filter === f.id ? 'is-on' : ''}
                  onClick={() => setParams(f.id === 'all' ? {} : { mode: f.id })}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
          <RoomList filter={filter} rooms={rooms} />
        </Panel>
        <SidePanels locked={locked} />
      </div>
    </main>
  );
}
