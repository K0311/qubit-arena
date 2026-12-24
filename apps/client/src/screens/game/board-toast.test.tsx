import { describe, expect, it } from 'vitest';
import type { Step } from '../../lib/anim/timeline';
import { toastFor } from './board-toast';

const step = (s: object) => s as Step;

describe('cards over the board (ui-spec §13)', () => {
  it('a measurement says where the ball landed, and whether the partner went with it', () => {
    const plain = toastFor(step({ kind: 'measure', from: 'PLUS', to: 'ONE' }));
    expect(plain).toMatchObject({ big: '|1⟩', aside: 'Result' });
    expect(plain!.sub).not.toContain('entangled');
    const fog = toastFor(step({ kind: 'measure', from: 'CENTER', to: 'ZERO' }));
    expect(fog!.sub).toContain('entangled');
  });

  it('measuring a pole is a failed punt', () => {
    const t = toastFor(step({ kind: 'measure', from: 'ONE', to: 'ONE' }));
    expect(t).toMatchObject({ big: '|1⟩', aside: 'Failed punt' });
  });

  it('a touchdown names the side and its own end zone', () => {
    const t = toastFor(step({ kind: 'touchdown', at: 'MINUS', side: 'RED' }));
    expect(t).toMatchObject({ big: 'Red +1', tone: 'red' });
    expect(t!.sub).toContain('|−⟩');
  });

  it('an ordinary move has no card', () => {
    expect(toastFor(step({ kind: 'hop', from: 'ZERO', to: 'ONE' }))).toBeNull();
  });
});
