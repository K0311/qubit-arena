import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import {
  applyCnot,
  createGame,
  defaultConfig,
  mulberry32,
  teamState,
  viewFor,
  type GameState,
} from '@qa/engine';
import type { Room, ServerMessage } from '@qa/protocol';

const send = vi.fn();
vi.mock('../../net/connection', () => ({ connection: vi.fn(), send: (m: unknown) => send(m) }));

const { useGame } = await import('../../state/store');
const { useSettings } = await import('../../state/settings');
const { GameScreen } = await import('./game-screen');

const seat = (name: string) => ({ name, ready: true, connected: true, bot: false, host: false });

function load(state: GameState) {
  const config = defaultConfig('TEAM');
  const room: Room = {
    code: 'QX7-42',
    name: 'Team',
    mode: 'TEAM',
    visibility: 'PUBLIC',
    status: 'PLAYING',
    settings: { ...config, deckCounts: { ...config.deckCounts } },
    seats: { P1: seat('Ann'), P2: seat('Bo'), P3: seat('Cy'), P4: seat('Di') },
    spectators: 0,
    botLevel: 'EASY',
  };
  const store = useGame.getState();
  store.leftRoom();
  store.receive({ type: 'ROOM_STATE', stateVersion: 1, room, you: { seat: 'P1', host: false } });
  store.receive({
    type: 'GAME_VIEW',
    stateVersion: 2,
    view: viewFor(state, 'P1'),
    clocks: { gameMs: 900_000, turnMs: 9_000, logGameMs: state.log.map(() => 900_000) },
  } as unknown as ServerMessage);
}

const show = () =>
  render(
    <MemoryRouter>
      <GameScreen />
    </MemoryRouter>,
  );

beforeEach(() => {
  send.mockClear();
  useSettings.setState({ board: '2D', tips: true });
});

describe('Team fog with three qubits (rules.md §4.4)', () => {
  const base = createGame(defaultConfig('TEAM'), mulberry32(4)).state;
  const fog = (side: 'BLUE' | 'RED'): GameState => ({
    ...base,
    qubits: applyCnot(teamState('PLUS', 'PLUS', 'ZERO'), side),
  });

  it('labels the fog with its owner in words and shows both partners', () => {
    load(fog('RED'));
    show();
    const f = screen.getByTestId('fog');
    expect(f.getAttribute('data-owner')).toBe('RED');
    expect(f.textContent).toBe('fog (Red)');
    expect(screen.getByText('Blue partner')).toBeTruthy();
    expect(screen.getByText('Red partner')).toBeTruthy();
  });

  it('shows the Team fog tip once, and not when learning tips are off', () => {
    load(fog('BLUE'));
    const { unmount } = show();
    expect(screen.getByTestId('team-fog-tip').textContent).toMatch(/own partner/);
    fireEvent.click(screen.getByText('Got it'));
    expect(screen.queryByTestId('team-fog-tip')).toBeNull();
    unmount();

    useSettings.setState({ tips: false });
    load(fog('BLUE'));
    show();
    expect(screen.queryByTestId('team-fog-tip')).toBeNull();
  });

  it('no fog label and no tip while the ball is on the board', () => {
    load(base);
    show();
    expect(screen.queryByTestId('fog')).toBeNull();
    expect(screen.queryByTestId('team-fog-tip')).toBeNull();
  });
});
