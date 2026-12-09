import type { Side, Winner } from '@qa/engine';

/** Every account starts here in each mode. */
export const START_RATING = 1000;
/** Standard Elo step: an even game moves each side by K/2. */
export const K_FACTOR = 32;

/** Chance that a side rated `a` beats a side rated `b`, by the Elo formula. */
export function expectedScore(a: number, b: number): number {
  return 1 / (1 + 10 ** ((b - a) / 400));
}

const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/**
 * Rating change for each side of one finished match. A Team side plays as its average rating
 * and every member gets the same change, so neither teammate can carry the other's points.
 * Red's change is minus Blue's, so the pool of points never grows or shrinks.
 */
export function rateMatch(
  ratings: Readonly<Record<Side, readonly number[]>>,
  winner: Winner,
): Record<Side, number> {
  const blueScore = winner === 'BLUE' ? 1 : winner === 'DRAW' ? 0.5 : 0;
  const exact = K_FACTOR * (blueScore - expectedScore(mean(ratings.BLUE), mean(ratings.RED)));
  // `|| 0` turns a rounded -0 into 0, which toEqual and Object.is treat as different.
  const blue = Math.round(exact) || 0;
  return { BLUE: blue, RED: -blue || 0 };
}
