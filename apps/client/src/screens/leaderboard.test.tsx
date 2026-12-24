import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const send = vi.fn();
vi.mock('../net/connection', () => ({ connection: vi.fn(), send: (m: unknown) => send(m) }));

const { useGame } = await import('../state/store');
const { LeaderboardScreen } = await import('./leaderboard');

const row = (rank: number, name: string, rating: number) => ({
  rank,
  name,
  rating,
  games: 3,
  wins: 2,
  draws: 0,
});

beforeEach(() => {
  send.mockClear();
  useGame.setState({ account: null, leaderboard: { SOLO: null, TEAM: null } });
});

describe('Leaderboard (ui-spec §17, P-6.1)', () => {
  it('asks for Solo first, lists the rows and marks your own', () => {
    useGame.setState({ account: { name: 'Bob' } });
    render(
      <MemoryRouter>
        <LeaderboardScreen />
      </MemoryRouter>,
    );
    expect(send).toHaveBeenCalledWith({ type: 'GET_LEADERBOARD', mode: 'SOLO' });
    act(() =>
      useGame.getState().receive({
        type: 'LEADERBOARD',
        mode: 'SOLO',
        rows: [row(1, 'Ann', 1040), row(2, 'Bob', 990)],
      }),
    );
    const rows = screen.getAllByTestId(/^leaderboard-row-/);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Ann'),
      expect.stringContaining('Bob'),
    ]);
    expect(rows[1]!.className).toContain('is-you');
    // The same players stand on the podium, and your own rank is under it.
    const places = screen.getAllByRole('listitem').map((x) => x.textContent);
    expect(places).toEqual(['No. 1Ann1040', 'No. 2Bob990']);
    expect(screen.getByText('990 rating · 3 games')).toBeTruthy();
  });

  it('switching to Team asks for the Team table; an empty table says how to get on it', () => {
    render(
      <MemoryRouter>
        <LeaderboardScreen />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByTestId('leaderboard-mode-TEAM'));
    expect(send).toHaveBeenLastCalledWith({ type: 'GET_LEADERBOARD', mode: 'TEAM' });
    act(() => useGame.getState().receive({ type: 'LEADERBOARD', mode: 'TEAM', rows: [] }));
    expect(screen.getByTestId('leaderboard-empty')).toBeTruthy();
    expect(screen.getByText('No one yet')).toBeTruthy();
    expect(screen.getByText('Guests are not ranked')).toBeTruthy();
  });
});
