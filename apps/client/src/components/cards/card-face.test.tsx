import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { CARD_KINDS, SINGLE_GATES } from '@qa/engine';
import { en } from '../../i18n/en';
import { CardFace } from './card-face';

/** The moves of rules.md §3.2, typed by hand: "↔" pairs once, "→" one by one. */
const EXPECTED = {
  I: [],
  X: ['MINUS_I↔PLUS_I', 'ZERO↔ONE'],
  Y: ['PLUS↔MINUS', 'ZERO↔ONE'],
  Z: ['MINUS_I↔PLUS_I', 'PLUS↔MINUS'],
  H: ['MINUS_I↔PLUS_I', 'ONE↔MINUS', 'ZERO↔PLUS'],
  S: ['MINUS_I→PLUS', 'MINUS→MINUS_I', 'PLUS_I→MINUS', 'PLUS→PLUS_I'],
  SX: ['MINUS_I→ONE', 'ONE→PLUS_I', 'PLUS_I→ZERO', 'ZERO→MINUS_I'],
} as const;

const texts = (el: Element) => [...el.querySelectorAll('text')].map((t) => t.textContent);

describe('CardFace (ui-spec §8.1)', () => {
  it.each(SINGLE_GATES)('%s draws exactly the moves of its gate', (kind) => {
    const { container } = render(<CardFace kind={kind} />);
    const lines = [...container.querySelectorAll<SVGGElement>('[data-from]')].map(
      ({ dataset: d }) => `${d.from}${d.twoWay === 'true' ? '↔' : '→'}${d.to}`,
    );
    expect(lines.sort()).toEqual([...EXPECTED[kind]].sort());
    // One-way moves have an arrow head, swaps do not.
    expect(container.querySelectorAll('polygon')).toHaveLength(
      EXPECTED[kind].filter((l) => l.includes('→')).length,
    );
  });

  it.each(CARD_KINDS)('%s shows its family and caption', (kind) => {
    const { container } = render(<CardFace kind={kind} />);
    expect(texts(container)).toContain(en.cards[kind].family);
    expect(texts(container)).toContain(en.cards[kind].caption);
  });

  it('turns the ring round for Red, as the board does', () => {
    const top = (side: 'BLUE' | 'RED') => {
      const { container } = render(<CardFace kind="H" side={side} />);
      const states = [...container.querySelectorAll('.card-face__state')];
      const y = (t: Element) =>
        Number(/translate\(\S+ (\S+)\)/.exec(t.parentElement!.getAttribute('transform')!)![1]);
      return states.sort((a, b) => y(a) - y(b))[0]!.textContent;
    };
    expect(top('BLUE')).toBe('+');
    expect(top('RED')).toBe('−');
  });
});
