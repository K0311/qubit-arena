import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { colors, fonts, gateColors } from './tokens';

const css = readFileSync('src/theme/tokens.css', 'utf8');

/** The value of a CSS variable, following var() to the end. */
function cssVar(name: string): string {
  const value = new RegExp(`--${name}: ([^;]+);`).exec(css)?.[1];
  if (!value) throw new Error(`no --${name} in tokens.css`);
  const next = /^var\(--([\w-]+)\)$/.exec(value)?.[1];
  return next ? cssVar(next) : value;
}
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('design tokens (ui-spec §2)', () => {
  it('tokens.ts and tokens.css hold the same colours', () => {
    const flat = (s: string) => s.toLowerCase().replace(/\s|(?<![\d.])0(?=\.)/g, '');
    // accentPurpleDeep is only for the additive 3D fog, so it has no CSS variable.
    for (const [k, v] of Object.entries(colors)) {
      if (k !== 'accentPurpleDeep') expect(flat(cssVar(kebab(k))), k).toBe(flat(v));
    }
    for (const [k, v] of Object.entries(gateColors))
      expect(flat(cssVar(`gate-${k.toLowerCase()}`)), k).toBe(flat(v));
  });

  it('tokens.ts and tokens.css name the same fonts', () => {
    const first = (s: string) => s.split(',')[0]!.replace(/["']/g, '');
    for (const [k, v] of Object.entries(fonts))
      expect(first(cssVar(`font-${k}`)), k).toBe(first(v));
  });

  it.each([
    ['ink', 'card'],
    ['soft', 'card'],
    ['soft', 'space'],
    ['on-light', 'ink'],
    ['on-band', 'band'],
    ['on-light', 'blue'],
    ['on-light', 'red'],
    ['blue-soft', 'card'],
    ['red-soft', 'card'],
    ['error', 'card'],
  ])('text --%s on --%s is readable (WCAG AA, 4.5:1)', (text, background) => {
    expect(contrast(cssVar(text), cssVar(background))).toBeGreaterThanOrEqual(4.5);
  });
});
