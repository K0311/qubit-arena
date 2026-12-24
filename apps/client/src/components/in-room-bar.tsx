import { useLocation, useNavigate } from 'react-router';
import { en } from '../i18n/en';
import { send } from '../net/connection';
import { useGame } from '../state/store';
import { Button } from './ui/button';

/** Where the player's room lives: the waiting room before the game, the game after it starts. */
export const roomPath = (code: string, status: string) =>
  status === 'WAITING' ? `/room/${code}` : `/game/${code}`;

/**
 * The browser's Back button or a menu link leaves the room screen but not the room: the server
 * still holds the seat. Without this bar the player sits in a room they cannot see (ui-spec §3).
 */
export function InRoomBar() {
  const room = useGame((s) => s.room);
  const leftRoom = useGame((s) => s.leftRoom);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // A tutorial room is left with its screen (tutorial.tsx), so it never needs this bar.
  if (!room || room.tutorial) return null;
  const path = roomPath(room.code, room.status);
  if (pathname === path) return null;
  // The study goes on after the game: no way back to the board during the quiz and the survey.
  if (pathname === '/study' && room.status === 'FINISHED') return null;
  const playing = room.status !== 'WAITING';
  const taken = Object.values(room.seats).filter(Boolean).length;
  const state = {
    WAITING: en.inRoom.seated(taken, room.mode === 'SOLO' ? 2 : 4),
    PLAYING: en.inRoom.playing,
    FINISHED: en.inRoom.finished,
  }[room.status];
  return (
    <div className="page-bar" role="status" data-testid="in-room-bar">
      <i className="page-bar__dot" aria-hidden="true" />
      <b>{en.inRoom.label}</b>
      <span>{`${en.modes[room.mode]} · ${room.code} · ${state}`}</span>
      <Button size="small" data-testid="in-room-back" onClick={() => navigate(path)}>
        {playing ? en.lobby.backToGame : en.lobby.backToRoom} →
      </Button>
      <Button
        size="small"
        variant="secondary"
        data-testid="in-room-leave"
        onClick={() => {
          send({ type: 'LEAVE' });
          leftRoom();
        }}
      >
        {en.inRoom.leave}
      </Button>
    </div>
  );
}
