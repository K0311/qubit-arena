import { boardPoint, type BoardEdge } from '@qa/engine';

/**
 * Where the gate label sits on its line, as a share of the way from `a` to `b`. In the middle, the
 * labels of crossing lines would cover each other: lines through the centre all meet there, and the
 * arrows across the ring cross another line at their midpoint. Nothing crosses the lines between
 * neighbours, so theirs stays in the middle. Both boards use this.
 */
export function edgeLabelAt({ a, b, directed }: Pick<BoardEdge, 'a' | 'b' | 'directed'>): number {
  const [pa, pb] = [boardPoint(a), boardPoint(b)];
  const throughCentre = Math.hypot(pa.x + pb.x, pa.y + pb.y) < 0.1;
  const neighbours = Math.hypot(pa.x - pb.x, pa.y - pb.y) < 1.1;
  return throughCentre ? 0.3 : directed && !neighbours ? 0.6 : 0.5;
}
