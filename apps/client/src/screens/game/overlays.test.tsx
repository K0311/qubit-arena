import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import {
  applyAction,
  applyCnot,
  createGame,
  defaultConfig,
  kickoffState,
  mulberry32,
  questionById,
  viewFor,
  type GameState,
  type Mode,
  type PlayerId,
} from '@qa/engine';
import type { Room, ServerMessage } from '@qa/protocol';

const send = vi.fn();
vi.mock('../../net/connection', () => ({ connection: vi.fn(), send: (m: unknown) => send(m) }));

const { useGame } = await import('../../state/store');
const { GameScreen } = await import('./game-screen');
const { StatePanel } = await import('./state-panel');
const { SettingsScreen } = await import('../settings');
const { useSettings } = await import('../../state/settings');

const seat = (name: string) => ({ name, ready: true, connected: true, bot: false, host: false });
function room(mode: Mode, status: Room['status'] = 'PLAYING'): Room {
  const config = defaultConfig(mode);
  return {
    code: 'QX7-42',
    name: 'Test',
    mode,
    visibility: 'PUBLIC',
    status,
    settings: { ...config, deckCounts: { ...config.deckCounts } },
    seats:
      mode === 'SOLO'
        ? { P1: seat('Ann'), P2: seat('Bo') }
        : { P1: seat('Ann'), P2: seat('Bo'), P3: seat('Cy'), P4: seat('Di') },
    spectators: 0,
    botLevel: 'EASY',
  };
}

let version = 1;
function push(state: GameState, viewer: PlayerId | 'SPECTATOR', fresh = false) {
  const store = useGame.getState();
  if (fresh) {
    store.leftRoom();
    version = 1;
    store.receive({
      type: 'ROOM_STATE',
      stateVersion: version++,
      room: room(state.config.mode, state.phase === 'FINISHED' ? 'FINISHED' : 'PLAYING'),
      you: { seat: viewer, host: false },
    } as ServerMessage);
  }
  store.receive({
    type: 'GAME_VIEW',
    stateVersion: version++,
    view: viewFor(state, viewer),
    clocks: { gameMs: 0, turnMs: null, logGameMs: state.log.map(() => 0) },
  } as unknown as ServerMessage);
}

/** Time up at 0 : 0, then one card that does not score → Quantum Challenge. */
function toChallenge(mode: Mode): GameState {
  const rng = mulberry32(11);
  const start = applyAction(
    createGame(defaultConfig(mode), rng).state,
    { type: 'TIME_UP' },
    rng,
  ).state;
  for (const c of start.hands[start.turn]!) {
    const s = applyAction(
      start,
      { type: 'PLAY_CARD', player: start.turn, cardId: c.id },
      rng,
    ).state;
    if (s.phase === 'CHALLENGE') return s;
  }
  throw new Error('no non-scoring card');
}

function answer(s: GameState, player: PlayerId, choice: number): GameState {
  const id = s.challenge!.questionIds[s.challenge!.index]!;
  return applyAction(s, { type: 'CHALLENGE_ANSWER', player, questionId: id, choice }, mulberry32(1))
    .state;
}

const renderGame = () =>
  render(
    <MemoryRouter>
      <GameScreen />
    </MemoryRouter>,
  );

beforeEach(() => send.mockClear());

describe('Quantum Challenge overlay (ui-spec §9)', () => {
  it('shows the question with exactly the choices sent, and sends the answer', () => {
    const s = toChallenge('SOLO');
    push(s, 'P1', true);
    renderGame();
    const q = questionById(s.challenge!.questionIds[0]!);
    expect(screen.getByText(q.prompt)).toBeTruthy();
    expect(screen.getAllByTestId(/^challenge-option-/)).toHaveLength(q.choices.length);
    fireEvent.click(screen.getByTestId('challenge-option-1'));
    expect(send).toHaveBeenCalledWith({ type: 'CHALLENGE_ANSWER', questionId: q.id, choice: 1 });
  });

  it('Team: the teammate sees the side answer, who submitted it, and cannot answer again', () => {
    let s = toChallenge('TEAM');
    s = answer(s, 'P1', 2);
    push(s, 'P2', true);
    renderGame();
    const mine = screen.getByTestId('challenge-option-2');
    expect(mine.className).toContain('is-mine');
    expect(mine.textContent).toContain("Your team's answer");
    expect(screen.getByTestId('challenge-status-BLUE').textContent).toContain('P1');
    expect(screen.getByTestId('challenge-status-RED').textContent).toContain('still answering');
    expect(mine).toHaveProperty('disabled', true);
  });

  it('spectators watch but cannot answer', () => {
    push(toChallenge('SOLO'), 'SPECTATOR', true);
    renderGame();
    expect(screen.getByTestId('challenge-option-0')).toHaveProperty('disabled', true);
  });

  it('reveals the correct answer and its explanation after both sides answer', () => {
    let s = toChallenge('SOLO');
    push(s, 'P1', true);
    renderGame();
    const q = questionById(s.challenge!.questionIds[0]!);
    s = answer(answer(s, 'P1', q.answer), 'P2', (q.answer + 1) % q.choices.length);
    act(() => push(s, 'P1'));
    expect(screen.getByTestId('challenge-explanation').textContent).toContain(q.explanation);
    expect(screen.getByTestId(`challenge-option-${q.answer}`).className).toContain('is-correct');
    // The question on screen was answered by both, even though the server moved on.
    expect(screen.getByTestId('challenge-status-BLUE').textContent).toContain('P1');
    expect(screen.getByTestId('challenge-status-RED').textContent).toContain('P2');
  });
});

describe('windows over the game (ui-spec §7.6)', () => {
  const solo = () => createGame(defaultConfig('SOLO'), mulberry32(5)).state;

  it('gate reference: nine cards that turn over to their moves and deck count; Esc closes', () => {
    const s = solo();
    push(s, 'P1', true);
    renderGame();
    fireEvent.click(screen.getByLabelText('Gate reference and rules'));
    expect(screen.getAllByTestId(/^flip-/)).toHaveLength(9);
    const h = screen.getByTestId('flip-H');
    expect(h.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(h);
    expect(h.getAttribute('aria-pressed')).toBe('true');
    expect(h.getAttribute('aria-label')).toContain('|0⟩ ↔ |+⟩');
    expect(h.getAttribute('aria-label')).toContain(`In deck ×${s.config.deckCounts.H}`);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('flip-H')).toBeNull();
  });

  it('Leave asks first; while it is open, Enter does not play the picked card', () => {
    const s = solo();
    push(s, s.turn, true);
    renderGame();
    fireEvent.click(screen.getByTestId('hand-card-0'));
    fireEvent.click(screen.getByText('Leave'));
    expect(screen.getByRole('dialog').textContent).toContain('A bot takes your seat after 30 s');
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Stay'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a spectator who leaves is not told that a bot takes a seat', () => {
    push(solo(), 'SPECTATOR', true);
    renderGame();
    fireEvent.click(screen.getByText('Leave'));
    expect(screen.getByRole('dialog').textContent).not.toContain('bot');
  });
});

describe('Result overlay (ui-spec §10)', () => {
  function finished(): GameState {
    let s = toChallenge('SOLO');
    for (let i = 0; i < 5; i++) {
      const q = questionById(s.challenge!.questionIds[s.challenge!.index]!);
      s = answer(answer(s, 'P1', q.answer), 'P2', (q.answer + 1) % q.choices.length);
    }
    expect(s.phase).toBe('FINISHED');
    return s;
  }

  it('shows winner, score, reason and stats; Play Again sends REMATCH', () => {
    push(finished(), 'P1', true);
    renderGame();
    expect(screen.getByTestId('result-winner').textContent).toBe('Blue team wins');
    expect(screen.getByText('Victory')).toBeTruthy();
    expect(screen.getByTestId('result-reason').textContent).toBe('Quantum Challenge 5 : 0');
    // The big score is the one that decided the game; the tied points stand under it.
    expect(screen.getByTestId('result-score').textContent).toBe('Quantum Challenge5:0Points 0 : 0');
    // A 0 : 0 win must say why the Challenge decided it.
    expect(screen.getByText('Tied on points, so the Quantum Challenge decided it.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('result-play-again'));
    expect(send).toHaveBeenCalledWith({ type: 'REMATCH' });
    expect(screen.queryByText('Take the learning check →')).toBeNull();
  });

  it('ends with what this game taught, counted from the log (post-game insights)', () => {
    const s = finished();
    push(s, 'P1', true);
    renderGame();
    const box = screen.getByTestId('result-insights');
    const items = box.querySelectorAll('[data-insight]');
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThanOrEqual(3);
  });

  it('the last reveal keeps the challenge points although the game is over', () => {
    const s = finished();
    push(s, 'P1', true);
    const first = renderGame();
    // Fresh screen: no reveal, so the result shows; the points come from the log.
    expect(screen.getByTestId('result-reason').textContent).toBe('Quantum Challenge 5 : 0');
    first.unmount();
    const before = toChallenge('SOLO');
    push(before, 'P1', true);
    const { unmount } = renderGame();
    let s2 = before;
    for (let i = 0; i < 5; i++) {
      const q = questionById(s2.challenge!.questionIds[s2.challenge!.index]!);
      s2 = answer(answer(s2, 'P1', q.answer), 'P2', (q.answer + 1) % q.choices.length);
      act(() => push(s2, 'P1'));
    }
    const points = document.querySelectorAll('.ch-side__points');
    expect([...points].map((p) => p.textContent)).toEqual(['5', '0']);
    unmount();
  });

  it('a rated game shows the rating change (P-6.1); an unrated one shows none', () => {
    push(finished(), 'P1', true);
    const { unmount } = renderGame();
    expect(screen.queryByTestId('result-rating')).toBeNull();
    act(() =>
      useGame
        .getState()
        .receive({ type: 'RATING_CHANGE', mode: 'SOLO', before: 1000, after: 1016 }),
    );
    expect(screen.getByTestId('result-rating').textContent).toBe('Rating 1000 → 1016 (+16)');
    unmount();
  });

  it('the losing side sees DEFEAT; spectators get no Play Again', () => {
    const s = finished();
    push(s, 'P2', true);
    const { unmount } = renderGame();
    expect(screen.getByText('Defeat')).toBeTruthy();
    unmount();
    push(s, 'SPECTATOR', true);
    renderGame();
    expect(screen.queryByTestId('result-play-again')).toBeNull();
  });
});

describe('state panel (ui-spec §7.4)', () => {
  it('single-qubit state, 100/0 and the green indicator off the fog', () => {
    render(<StatePanel qubits={kickoffState('ZERO')} ball="ZERO" partner="PLUS" />);
    expect(screen.getByTestId('state-psi').textContent).toBe('|ψ⟩ = 1|0⟩ + 0|1⟩');
    expect(screen.getByTestId('state-fog-indicator').getAttribute('data-fog')).toBe('false');
    expect(screen.getByText('100 %')).toBeTruthy();
  });

  it('keeps the numbers folded away, and Enter on their button does not play a card', () => {
    const onKey = vi.fn();
    window.addEventListener('keydown', onKey);
    render(<StatePanel qubits={kickoffState('ZERO')} ball="ZERO" partner="PLUS" />);
    expect(screen.getByTestId('state-math').hasAttribute('open')).toBe(false);
    fireEvent.keyDown(screen.getByText('Show the maths'), { key: 'Enter' });
    expect(onKey).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onKey);
  });

  it('two-qubit amplitudes and the purple indicator in the fog', () => {
    render(<StatePanel qubits={applyCnot(kickoffState('ZERO'))} ball="FOG" partner="FOG" />);
    expect(screen.getByTestId('state-psi').textContent).toBe('|ψ⟩ = (|00⟩ + |11⟩) / √2');
    expect(screen.getByTestId('state-fog-indicator').getAttribute('data-fog')).toBe('true');
    expect(screen.getAllByText('50 %')).toHaveLength(2);
  });
});

describe('quick emotes (rules.md §9)', () => {
  it('a player picks an emote, the server echoes it, and a bubble shows by the sender', () => {
    const solo = createGame(defaultConfig('SOLO'), mulberry32(5)).state;
    push(solo, 'P1', true);
    renderGame();
    fireEvent.click(screen.getByTestId('emote-open'));
    fireEvent.click(screen.getByTestId('emote-GG'));
    expect(send).toHaveBeenCalledWith({ type: 'EMOTE', emote: 'GG' });
    // The picker closes after one pick.
    expect(screen.queryByTestId('emote-GG')).toBeNull();
    act(() => {
      useGame.getState().receive({ type: 'EMOTE', from: 'P2', emote: 'WOW', at: 1 });
    });
    expect(screen.getByTestId('emote-bubble-P2').textContent).toContain('Wow!');
  });

  it('spectators can see emotes but get no picker', () => {
    const solo = createGame(defaultConfig('SOLO'), mulberry32(5)).state;
    push(solo, 'SPECTATOR', true);
    renderGame();
    expect(screen.queryByTestId('emote-open')).toBeNull();
    act(() => {
      useGame.getState().receive({ type: 'EMOTE', from: 'P1', emote: 'HELLO', at: 1 });
    });
    expect(screen.getByTestId('emote-bubble-P1').textContent).toContain('Hi!');
  });
});

describe('team chat (rules.md §9)', () => {
  it('shows team lines and sends new ones; absent in Solo', () => {
    const team = createGame(defaultConfig('TEAM'), mulberry32(5)).state;
    push(team, 'P1', true);
    useGame.getState().receive({ type: 'CHAT', from: 'P2', name: 'Bo', text: 'go H', at: 1 });
    renderGame();
    expect(screen.getByTestId('team-chat').textContent).toContain('go H');
    fireEvent.change(screen.getByTestId('team-chat-input'), { target: { value: 'ok!' } });
    fireEvent.submit(screen.getByTestId('team-chat-input').closest('form')!);
    expect(send).toHaveBeenCalledWith({ type: 'CHAT', text: 'ok!' });
  });

  it('closed, its button counts only what the teammate wrote since', () => {
    const team = createGame(defaultConfig('TEAM'), mulberry32(5)).state;
    push(team, 'P1', true);
    const line = (from: PlayerId, text: string, at: number) =>
      act(() =>
        useGame
          .getState()
          .receive({ type: 'CHAT', from, name: from === 'P1' ? 'Ann' : 'Bo', text, at }),
      );
    line('P2', 'before', 1);
    renderGame();
    const shut = () => screen.getByTestId('team-chat').closest('[hidden]') !== null;
    expect(shut()).toBe(false);
    fireEvent.click(screen.getByLabelText('Close Team chat'));
    expect(shut()).toBe(true);
    expect(screen.queryByTestId('team-chat-unread')).toBeNull();
    line('P2', 'after', 2);
    line('P1', 'mine', 3);
    expect(screen.getByTestId('team-chat-unread').textContent).toBe('1');
    fireEvent.click(screen.getByTestId('team-chat-toggle'));
    expect(shut()).toBe(false);
    expect(screen.queryByTestId('team-chat-unread')).toBeNull();
  });
});

describe('settings (ui-spec §12)', () => {
  it('saves to localStorage and the board follows them', () => {
    localStorage.clear();
    useSettings.getState().reset();
    render(
      <MemoryRouter>
        <SettingsScreen />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Show gate labels on the board' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Star' }));
    expect(JSON.parse(localStorage.getItem('qa.settings')!)).toMatchObject({
      showLabels: false,
      ball: 'star',
    });
    // jsdom has no WebGL: 3D and the camera views are offered but cannot be picked.
    expect(screen.getByRole('radio', { name: '3D (WebGL not available)' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.getByRole('radio', { name: 'Goal' })).toHaveProperty('disabled', true);
  });

  it('audio settings (P-6.3): sound on, music on, volume low by default, and saved', () => {
    localStorage.clear();
    useSettings.getState().reset();
    render(
      <MemoryRouter>
        <SettingsScreen />
      </MemoryRouter>,
    );
    expect(screen.getByRole('switch', { name: 'Sound effects' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(screen.getByRole('switch', { name: 'Music' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('settings-volume').textContent).toContain('40 %');
    fireEvent.click(screen.getByRole('switch', { name: 'Music' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Volume' }));
    expect(JSON.parse(localStorage.getItem('qa.settings')!)).toMatchObject({
      sfx: true,
      music: false,
      volume: 30,
    });
  });
});
