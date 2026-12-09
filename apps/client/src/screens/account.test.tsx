import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { ServerMessage } from '@qa/protocol';

const send = vi.fn();
vi.mock('../net/connection', () => ({ connection: vi.fn(), send: (m: unknown) => send(m) }));

const { useGame } = await import('../state/store');
const { AccountScreen } = await import('./account');

const show = () =>
  render(
    <MemoryRouter>
      <AccountScreen />
    </MemoryRouter>,
  );

const receive = (m: ServerMessage) => act(() => useGame.getState().receive(m));

beforeEach(() => {
  send.mockClear();
  localStorage.clear();
  useGame.setState({ account: null, authError: null, profile: null });
});

describe('Account screen (ui-spec §16, P-6.1)', () => {
  it('a guest signs in with name and password', () => {
    show();
    fireEvent.change(screen.getByTestId('account-name'), { target: { value: 'Ann' } });
    fireEvent.change(screen.getByTestId('account-password'), { target: { value: 'secret12' } });
    fireEvent.click(screen.getByTestId('account-submit'));
    expect(send).toHaveBeenCalledWith({ type: 'LOGIN', name: 'Ann', password: 'secret12' });
  });

  it('Create account sends REGISTER; a short password or name is caught before sending', () => {
    show();
    fireEvent.click(screen.getByTestId('account-tab-register'));
    fireEvent.change(screen.getByTestId('account-name'), { target: { value: 'Ann' } });
    fireEvent.change(screen.getByTestId('account-password'), { target: { value: 'short' } });
    fireEvent.click(screen.getByTestId('account-submit'));
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByTestId('account-error').textContent).toMatch(/8/);
    fireEvent.change(screen.getByTestId('account-password'), { target: { value: 'long enough' } });
    fireEvent.click(screen.getByTestId('account-submit'));
    expect(send).toHaveBeenCalledWith({ type: 'REGISTER', name: 'Ann', password: 'long enough' });
  });

  it('shows the server’s answer under the form (name taken, wrong password)', () => {
    show();
    receive({ type: 'ERROR', code: 'NAME_TAKEN', message: 'that name is taken' });
    expect(screen.getByTestId('account-error').textContent).toBe('that name is taken');
  });

  it('signed in: asks for the profile, shows both modes and recent matches, and signs out', () => {
    useGame.setState({ account: { name: 'Ann' } });
    show();
    expect(send).toHaveBeenCalledWith({ type: 'GET_PROFILE' });
    receive({
      type: 'PROFILE',
      name: 'Ann',
      stats: {
        SOLO: { rating: 1016, games: 1, wins: 1, draws: 0 },
        TEAM: { rating: 1000, games: 0, wins: 0, draws: 0 },
      },
      history: [
        {
          matchId: 3,
          mode: 'SOLO',
          endedAt: Date.UTC(2027, 1, 1),
          seat: 'P1',
          side: 'BLUE',
          winner: 'BLUE',
          endReason: 'TARGET',
          blueScore: 7,
          redScore: 3,
          rated: true,
          ratingBefore: 1000,
          ratingAfter: 1016,
          players: [
            { seat: 'P1', side: 'BLUE', name: 'Ann' },
            { seat: 'P2', side: 'RED', name: 'Bob' },
          ],
        },
      ],
    });
    expect(screen.getByTestId('account-rating-SOLO').textContent).toContain('1016');
    expect(screen.getByTestId('account-rating-TEAM').textContent).toContain('1000');
    const row = screen.getByTestId('account-match-3');
    expect(row.textContent).toContain('Win');
    expect(row.textContent).toContain('7 : 3');
    expect(row.textContent).toContain('Bob');
    expect(row.textContent).toContain('+16');
    fireEvent.click(screen.getByTestId('account-signout'));
    expect(send).toHaveBeenCalledWith({ type: 'LOGOUT' });
  });
});
