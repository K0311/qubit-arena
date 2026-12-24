import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createTutorialGame, defaultConfig, viewFor } from '@qa/engine';
import type { Room, ServerMessage } from '@qa/protocol';

const send = vi.fn();
vi.mock('../net/connection', () => ({ connection: vi.fn(), send: (m: unknown) => send(m) }));

const { useGame } = await import('../state/store');
const { TutorialScreen } = await import('./tutorial');

const seat = (name: string, bot = false) => ({
  name,
  ready: true,
  connected: true,
  bot,
  host: !bot,
});

function loadLesson(id: number) {
  const { state } = createTutorialGame(id);
  const room: Room = {
    code: 'TUT-01',
    name: `Tutorial ${id}`,
    mode: 'SOLO',
    visibility: 'PRIVATE',
    status: 'PLAYING',
    settings: { ...defaultConfig('SOLO'), deckCounts: { ...state.config.deckCounts } },
    seats: { P1: seat('Ann'), P2: seat('Q-Bot P2', true) },
    spectators: 0,
    botLevel: 'EASY',
    tutorial: id,
  };
  const store = useGame.getState();
  store.leftRoom();
  store.receive({ type: 'ROOM_STATE', stateVersion: 1, room, you: { seat: 'P1', host: true } });
  store.receive({
    type: 'GAME_VIEW',
    stateVersion: 2,
    view: viewFor(state, 'P1'),
    clocks: { gameMs: 900_000, turnMs: null, logGameMs: state.log.map(() => 900_000) },
  } as unknown as ServerMessage);
}

const show = (id: number) =>
  render(
    <MemoryRouter initialEntries={[`/tutorial/${id}`]}>
      <Routes>
        <Route path="/tutorial/:lesson" element={<TutorialScreen />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  send.mockClear();
  localStorage.clear();
});

describe('tutorial coach (ui-spec §11, issue #47)', () => {
  it('points at the dome the coached card leads to before any card is picked', () => {
    // Lesson 1 starts at |0⟩ and asks for X, which moves the ball to |1⟩.
    loadLesson(1);
    show(1);
    // Still on the intro: nothing is pointed at yet.
    expect(screen.queryByTestId('preview-target')).toBeNull();
    fireEvent.click(screen.getByTestId('tutorial-start'));
    expect(screen.getByTestId('preview-target').getAttribute('data-positions')).toBe('ONE');
    expect(screen.getByTestId('tutorial-target').textContent).toContain('|1⟩');
  });

  it('a card that takes the ball into the fog says so instead of naming a dome', () => {
    // Lesson 5 starts with CNOT from |0⟩ with the partner on |+⟩: into the fog. Lessons 1–4 done
    // so lesson 5 is open.
    localStorage.setItem('qa.tutorial.done', '[1,2,3,4]');
    loadLesson(5);
    show(5);
    fireEvent.click(screen.getByTestId('tutorial-start'));
    expect(screen.queryByTestId('preview-target')).toBeNull();
    expect(screen.getByTestId('tutorial-target').textContent).toMatch(/fog/i);
  });

  it('another card cannot be picked, by pointer or by key; it shakes the instruction', () => {
    loadLesson(1);
    show(1);
    fireEvent.click(screen.getByTestId('tutorial-start'));
    const animate = vi.fn();
    screen.getByTestId('tutorial-card').parentElement!.animate = animate;
    const cards = [0, 1, 2, 3].map((i) => screen.getByTestId(`hand-card-${i}`));
    const wrong = cards.findIndex((c) => c.getAttribute('data-gate') !== 'X');
    fireEvent.pointerDown(cards[wrong]!);
    fireEvent.keyDown(window, { key: String(wrong + 1) });
    expect(animate).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('preview-line')).toBeNull();
    fireEvent.keyDown(window, {
      key: String(cards.findIndex((c) => c.getAttribute('data-gate') === 'X') + 1),
    });
    expect(screen.getByTestId('preview-line').textContent).toContain('|1⟩');
    expect(animate).toHaveBeenCalledTimes(2);
  });
});
