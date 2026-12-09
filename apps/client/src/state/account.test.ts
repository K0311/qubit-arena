import { beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage } from '@qa/protocol';
import { authToken } from './auth-token';
import { useGame } from './store';

const signedIn: ServerMessage = {
  type: 'SIGNED_IN',
  account: { name: 'Ann' },
  authToken: 'v1.1.1800000000000.sig',
};

beforeEach(() => {
  localStorage.clear();
  useGame.getState().leftRoom();
  useGame.setState({
    account: null,
    leaderboard: { SOLO: null, TEAM: null },
    profile: null,
    toasts: [],
  });
});

describe('client store: accounts (P-6.1)', () => {
  it('SIGNED_IN keeps the account and saves the auth token for the next visit', () => {
    useGame.getState().receive(signedIn);
    expect(useGame.getState().account).toEqual({ name: 'Ann' });
    expect(authToken.get()).toBe('v1.1.1800000000000.sig');
  });

  it('SIGNED_OUT forgets the account, its token and its profile', () => {
    const { receive } = useGame.getState();
    receive(signedIn);
    receive({
      type: 'PROFILE',
      name: 'Ann',
      stats: {
        SOLO: { rating: 1000, games: 0, wins: 0, draws: 0 },
        TEAM: { rating: 1000, games: 0, wins: 0, draws: 0 },
      },
      history: [],
    });
    receive({ type: 'SIGNED_OUT' });
    expect(useGame.getState().account).toBeNull();
    expect(useGame.getState().profile).toBeNull();
    expect(authToken.get()).toBeNull();
  });

  it('a refused sign-in token is forgotten, so the next visit does not retry it', () => {
    authToken.set('old');
    useGame.getState().receive({ type: 'ERROR', code: 'BAD_LOGIN', message: 'sign in again' });
    expect(authToken.get()).toBeNull();
    expect(useGame.getState().authError).toBe('sign in again');
  });

  it('keeps one leaderboard per mode', () => {
    const { receive } = useGame.getState();
    const row = { rank: 1, name: 'Ann', rating: 1016, games: 1, wins: 1, draws: 0 };
    receive({ type: 'LEADERBOARD', mode: 'TEAM', rows: [row] });
    expect(useGame.getState().leaderboard).toEqual({ SOLO: null, TEAM: [row] });
  });

  it('RATING_CHANGE is kept for the result screen and dropped when the room resets', () => {
    const { receive } = useGame.getState();
    receive({ type: 'RATING_CHANGE', mode: 'SOLO', before: 1000, after: 1016 });
    expect(useGame.getState().ratingChange).toMatchObject({ before: 1000, after: 1016 });
    useGame.getState().leftRoom();
    expect(useGame.getState().ratingChange).toBeNull();
  });
});
