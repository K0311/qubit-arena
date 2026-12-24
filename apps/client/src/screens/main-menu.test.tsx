import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { MainMenu } from './main-menu';
import { useGame } from '../state/store';

const board = vi.hoisted(() => ({ card: false }));
vi.mock('../lib/graphics-card', () => ({ hasGraphicsCard: () => board.card }));
vi.mock('../components/board3d/menu-board', () => ({
  default: () => {
    throw new Error('no 3D here');
  },
}));

const show = () =>
  render(
    <MemoryRouter>
      <MainMenu />
    </MemoryRouter>,
  ).container;
const edit = () => {
  fireEvent.click(screen.getByTestId('player-badge'));
  return screen.getByRole('textbox', { name: 'Edit name' });
};

describe('main menu (ui-spec §4)', () => {
  beforeEach(() => {
    board.card = false;
    localStorage.setItem('qa.playerName', 'Ada');
    useGame.setState({ toasts: [], account: null });
  });

  it('saves a new name with Enter and says so', () => {
    show();
    const field = edit();
    fireEvent.change(field, { target: { value: 'Grace' } });
    fireEvent.submit(field);
    expect(screen.getByTestId('player-badge').textContent).toContain('Grace');
    expect(document.activeElement).toBe(screen.getByTestId('player-badge'));
    expect(localStorage.getItem('qa.playerName')).toBe('Grace');
    expect(useGame.getState().toasts.map((t) => t.text)).toEqual(['Name saved']);
  });

  it('keeps the old name on Escape', () => {
    show();
    const field = edit();
    fireEvent.change(field, { target: { value: 'Grace' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.getByTestId('player-badge').textContent).toContain('Ada');
    expect(localStorage.getItem('qa.playerName')).toBe('Ada');
  });

  it('refuses an empty name', () => {
    show();
    const field = edit();
    fireEvent.change(field, { target: { value: '  ' } });
    fireEvent.submit(field);
    expect(screen.getByRole('alert').textContent).toBe('Type at least 1 character');
    expect(localStorage.getItem('qa.playerName')).toBe('Ada');
  });

  it('shows the flat scene without a graphics card, or when the 3D board fails', async () => {
    expect(show().querySelector('.menu-scene')).toBeTruthy();
    document.body.innerHTML = '';
    board.card = true;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = show();
    expect(failed.querySelector('.menu-scene')).toBeNull();
    await vi.waitFor(() => expect(failed.querySelector('.menu-scene')).toBeTruthy());
    expect(screen.getByTestId('menu-play')).toBeTruthy();
    quiet.mockRestore();
  });
});
