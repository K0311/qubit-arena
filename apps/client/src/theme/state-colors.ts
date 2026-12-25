import type { Position } from '@qa/engine';

/** The six state colours from visual-design §2 (dome characters and board kets). */
export const stateColors: Readonly<Record<Position, string>> = {
  ZERO: '#F79933',
  PLUS: '#ED298C',
  MINUS_I: '#9E40F5',
  ONE: '#4080EB',
  MINUS: '#ED4A26',
  PLUS_I: '#40E699',
};

/** 0: the hex colour itself. 1: the hex numbers read as light, as in the Blender prototype. */
const SOFTNESS = 0.5;

/**
 * The same colour as it looks on a lit dome. The Blender colours are amounts of light (linear RGB),
 * which look much paler than the hex values. Half way there the domes are soft, yet still match the
 * labels, the map and the cards, and |0⟩ stays apart from |−⟩.
 */
export function litColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const v = ((n >> shift) & 255) / 255;
    const pale = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(255 * (v + (pale - v) * SOFTNESS));
  };
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}
