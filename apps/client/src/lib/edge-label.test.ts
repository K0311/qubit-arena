import { describe, expect, it } from 'vitest';
import { boardEdges, boardPoint, POSITIONS } from '@qa/engine';
import { edgeLabelAt } from './edge-label';

const spots = boardEdges().map((e) => {
  const [a, b, t] = [boardPoint(e.a), boardPoint(e.b), edgeLabelAt(e)];
  return { name: `${e.a}-${e.b}`, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
});

describe('gate labels on the board lines (ui-spec §7.2)', () => {
  // 1: the 2D board, seen from above. 0.42: the 3D board in Goal view, where depth looks shorter.
  it.each([1, 0.42])('never cover each other or a dome (depth × %f)', (depth) => {
    spots.forEach((s, i) => {
      for (const o of spots.slice(0, i)) {
        const apart = Math.abs(s.x - o.x) > 0.15 || Math.abs(s.y - o.y) * depth > 0.08;
        expect(apart, `${s.name} and ${o.name}`).toBe(true);
      }
      for (const p of POSITIONS) {
        const d = boardPoint(p);
        expect(Math.hypot(s.x - d.x, (s.y - d.y) * depth), `${s.name} on ${p}`).toBeGreaterThan(
          0.16,
        );
      }
    });
  });
});
