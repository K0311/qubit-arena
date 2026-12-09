import { describe, expect, it } from 'vitest';
import { expectedScore, K_FACTOR, rateMatch, START_RATING } from '../src/accounts/elo';

describe('Elo rating per mode (P-6.1)', () => {
  it('everyone starts at 1000', () => {
    expect(START_RATING).toBe(1000);
  });

  it('equal ratings expect 0.5; 400 points ahead expects about 0.91', () => {
    expect(expectedScore(1000, 1000)).toBeCloseTo(0.5, 9);
    expect(expectedScore(1400, 1000)).toBeCloseTo(10 / 11, 9);
  });

  it('a win between equals moves both by K/2, in opposite directions', () => {
    const r = rateMatch({ BLUE: [1000], RED: [1000] }, 'BLUE');
    expect(r).toEqual({ BLUE: K_FACTOR / 2, RED: -K_FACTOR / 2 });
  });

  it('a draw between equals changes nothing; a draw against a stronger side gains', () => {
    expect(rateMatch({ BLUE: [1000], RED: [1000] }, 'DRAW')).toEqual({ BLUE: 0, RED: 0 });
    const r = rateMatch({ BLUE: [1000], RED: [1200] }, 'DRAW');
    expect(r.BLUE).toBeGreaterThan(0);
    expect(r.RED).toBe(-r.BLUE);
  });

  it('an upset gains more than an expected win', () => {
    const upset = rateMatch({ BLUE: [900], RED: [1300] }, 'BLUE').BLUE;
    const expected = rateMatch({ BLUE: [1300], RED: [900] }, 'BLUE').BLUE;
    expect(upset).toBeGreaterThan(expected);
    expect(upset + expected).toBe(K_FACTOR);
  });

  it('Team: each side is rated by its average, and both teammates get the same change', () => {
    const team = rateMatch({ BLUE: [1100, 900], RED: [1000, 1000] }, 'RED');
    const solo = rateMatch({ BLUE: [1000], RED: [1000] }, 'RED');
    expect(team).toEqual(solo);
  });

  it('changes are whole numbers and the sides always sum to zero', () => {
    for (const [a, b] of [
      [1013, 987],
      [1500, 1000],
      [1000, 1777],
    ] as const) {
      for (const w of ['BLUE', 'RED', 'DRAW'] as const) {
        const r = rateMatch({ BLUE: [a], RED: [b] }, w);
        expect(Number.isInteger(r.BLUE)).toBe(true);
        expect(r.BLUE + r.RED).toBe(0);
      }
    }
  });
});
