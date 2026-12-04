import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kickoffState } from '@qa/engine';
import { AnimationPlayer } from '../../lib/anim/player';
import type { Step } from '../../lib/anim/timeline';
import { ImpactFx, impactsFor } from './impact-fx';

const td: Step = { kind: 'touchdown', at: 'PLUS', side: 'BLUE' };
const measure = { kind: 'measure', from: 'PLUS', to: 'ONE', height: 1.1, card: 'MEASURE' } as Step;

describe('impact effects (game feel)', () => {
  it('a touchdown flashes in the scoring team colour, shakes the board and throws confetti', () => {
    expect(impactsFor(td, 1000, false)).toEqual([
      { kind: 'flash', atMs: 0, tone: 'blue' },
      { kind: 'shake', atMs: 0, strength: 'big' },
      { kind: 'burst', atMs: 0, tone: 'blue' },
    ]);
  });

  it('a measurement flashes and shakes a little when the state collapses', () => {
    expect(impactsFor(measure, 1500, false)).toEqual([
      { kind: 'flash', atMs: 450, tone: 'white' },
      { kind: 'shake', atMs: 450, strength: 'small' },
    ]);
  });

  it('reduce motion keeps only the flash', () => {
    expect(impactsFor(td, 250, true).map((i) => i.kind)).toEqual(['flash']);
    expect(impactsFor(measure, 250, true).map((i) => i.kind)).toEqual(['flash']);
  });

  it('ordinary hops add nothing: the board animation is enough', () => {
    const hop = { kind: 'hop', from: 'ZERO', to: 'ONE' } as Step;
    expect(impactsFor(hop, 1000, false)).toEqual([]);
  });

  describe('on screen', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('fires when the touchdown step starts, then cleans up', () => {
      const player = new AnimationPlayer({ speed: 1, reduce: false });
      const board = document.createElement('div');
      const ref = createRef<HTMLDivElement>();
      (ref as { current: HTMLDivElement }).current = board;
      render(<ImpactFx player={player} reduce={false} boardRef={ref} />);
      // The screen opens on a kickoff (history, no animation), then the server logs a touchdown.
      const kick = [{ type: 'KICKOFF', ball: 'ZERO' }] as const;
      player.sync(kick, 'SOLO', 'ZERO', kickoffState('ZERO'), 0);
      player.sync(
        [...kick, { type: 'TOUCHDOWN', side: 'BLUE', player: 'P1' }],
        'SOLO',
        'ZERO',
        kickoffState('ZERO'),
        0,
      );
      expect(screen.queryByTestId('impact-flash-blue')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByTestId('impact-flash-blue')).toBeTruthy();
      expect(board.classList.contains('is-shaking-big')).toBe(true);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.queryByTestId('impact-flash-blue')).toBeNull();
      expect(board.classList.contains('is-shaking-big')).toBe(false);
    });
  });
});
