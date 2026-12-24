import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router';
import { SpaceBackground } from './space-background';
import { startSky } from './sky/sky-renderer';
import { DEFAULT_SETTINGS, useSettings } from '../state/settings';

vi.mock('./sky/sky-renderer', () => ({ startSky: vi.fn() }));
const sky = { setMotion: vi.fn(), stop: vi.fn() };

let navigate: NavigateFunction;
function Nav() {
  navigate = useNavigate();
  return null;
}
const show = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <SpaceBackground />
      <Nav />
    </MemoryRouter>,
  ).container;

describe('SpaceBackground (ui-spec §2.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(startSky).mockReturnValue(sky);
  });
  afterEach(() => act(() => useSettings.setState(DEFAULT_SETTINGS)));

  it('keeps one canvas when the screen changes, so the stars do not jump', () => {
    const el = show('/');
    const canvas = el.querySelector('canvas');
    act(() => void navigate('/lobby'));
    expect(el.querySelector('canvas')).toBe(canvas);
    expect(startSky).toHaveBeenCalledTimes(1);
    expect(sky.stop).not.toHaveBeenCalled();
  });

  it('shows the CSS sky when the browser cannot draw the real one', () => {
    vi.mocked(startSky).mockReturnValue(null);
    const el = show();
    expect(el.querySelector('.space-bg__stars')).toBeTruthy();
    expect(el.querySelector('canvas')?.hidden).toBe(true);
  });

  it('stops moving when Settings says "Always reduce"', () => {
    show();
    act(() => useSettings.setState({ reduceMotion: 'on' }));
    expect(sky.setMotion).toHaveBeenLastCalledWith(false);
  });

  it('draws the margin line on pages but not in the game', () => {
    const el = show('/lobby');
    expect(el.querySelector('.space-bg__rule')).toBeTruthy();
    act(() => void navigate('/game/AB1-23'));
    expect(el.querySelector('.space-bg__rule')).toBeNull();
  });
});
