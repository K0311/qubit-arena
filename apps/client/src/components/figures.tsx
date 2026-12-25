import { useEffect, useRef } from 'react';
import { BLOCH_VECTORS, POSITIONS, type BlochVector } from '@qa/engine';
import { KET } from '../lib/format';
import { useReduceMotion } from '../lib/use-reduce-motion';
import { litColor, stateColors } from '../theme/state-colors';
import { colors } from '../theme/tokens';
import { Characters } from './character';
import './figures.css';

/**
 * Calls `draw` every frame with a slowly growing angle. The caller moves its SVG shapes directly: a
 * React render every frame would be wasteful. With reduced motion it draws the start and stops.
 */
function useSpin(speed: number, start: number, draw: (angle: number) => void) {
  const reduce = useReduceMotion();
  const latest = useRef(draw);
  latest.current = draw;
  useEffect(() => {
    latest.current(start);
    if (reduce) return;
    let from: number | null = null;
    let frame = requestAnimationFrame(function step(now) {
      from ??= now;
      latest.current(start + ((now - from) / 1000) * speed);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [reduce, speed, start]);
}

const FLOOR = 214;
/** Second on the left, first in the middle, third on the right. */
const STEPS = [
  { x: 200, height: 92, medal: 'var(--medal-1)', look: 0 },
  { x: 74, height: 56, medal: 'var(--medal-2)', look: 0.6 },
  { x: 326, height: 34, medal: 'var(--medal-3)', look: -0.6 },
];

/** The leaderboard's top three on their steps; a place nobody holds yet stays empty. */
export function Podium({ players }: { players: number }) {
  return (
    <Characters
      viewBox="0 0 400 224"
      behind={STEPS.map(({ x, height }) => (
        <g key={x} className="podium-step">
          <path d={`M${x - 60} ${FLOOR - height}l12-22h96l12 22z`} />
          <path d={`M${x - 60} ${FLOOR - height}h120v${height}h-120z`} />
        </g>
      ))}
      spots={STEPS.slice(0, players).map(({ x, height, medal, look }) => ({
        x,
        y: FLOOR - height - 10,
        scale: 0.98,
        color: colors.teamBlue,
        ring: medal,
        look,
      }))}
    />
  );
}

/** A player with the six states circling: in front of the dome on the near half of the orbit. */
export function OrbitFigure() {
  const far = useRef<(SVGCircleElement | null)[]>([]);
  const near = useRef<(SVGCircleElement | null)[]>([]);
  useSpin(0.35, 0.3, (angle) => {
    POSITIONS.forEach((p, i) => {
      const a = angle + (i / POSITIONS.length) * 2 * Math.PI;
      const y = Math.sin(a);
      for (const [dots, shown] of [
        [far, y < 0],
        [near, y >= 0],
      ] as const) {
        const dot = dots.current[i];
        dot?.setAttribute('cx', String(200 + Math.cos(a) * 178));
        dot?.setAttribute('cy', String(112 + y * 20));
        dot?.setAttribute('r', String(8.5 + y * 1.5));
        dot?.setAttribute('visibility', shown ? 'visible' : 'hidden');
      }
    });
  });
  const dots = (list: typeof far) =>
    POSITIONS.map((p, i) => (
      <circle key={p} ref={(el) => void (list.current[i] = el)} fill={litColor(stateColors[p])} />
    ));
  return (
    <Characters
      viewBox="0 0 400 210"
      spots={[{ x: 200, y: 160, scale: 1.9, color: colors.teamBlue, look: 0.6 }]}
      behind={
        <>
          <ellipse className="orbit" cx="200" cy="112" rx="178" ry="20" />
          {dots(far)}
        </>
      }
      front={dots(near)}
    />
  );
}

const RADIUS = 100;
const TILT = 0.28;

/** The Bloch sphere seen from a little above, turned about its z axis. `depth` > 0 is nearer. */
function project([x, y, z]: BlochVector, angle: number) {
  const right = -x * Math.sin(angle) + y * Math.cos(angle);
  const toward = x * Math.cos(angle) + y * Math.sin(angle);
  return {
    x: right * RADIUS,
    y: -(z * Math.cos(TILT) - toward * Math.sin(TILT)) * RADIUS,
    depth: toward * Math.cos(TILT) + z * Math.sin(TILT),
  };
}

const TURN = Array.from({ length: 61 }, (_, i) => (i / 60) * 2 * Math.PI);
/** The three great circles through the states. */
const CIRCLES: readonly (readonly BlochVector[])[] = [
  TURN.map((t) => [Math.cos(t), Math.sin(t), 0]),
  TURN.map((t) => [Math.cos(t), 0, Math.sin(t)]),
  TURN.map((t) => [0, Math.cos(t), Math.sin(t)]),
];
const AXES = [
  ['ZERO', 'ONE'],
  ['PLUS', 'MINUS'],
  ['PLUS_I', 'MINUS_I'],
] as const;

/** The six states of the board where they sit on the Bloch sphere, slowly turning. */
export function BlochFigure() {
  const circles = useRef<(SVGPolylineElement | null)[]>([]);
  const axes = useRef<(SVGLineElement | null)[]>([]);
  const dots = useRef<(SVGCircleElement | null)[]>([]);
  const labels = useRef<(SVGTextElement | null)[]>([]);
  useSpin(0.25, 0.6, (angle) => {
    CIRCLES.forEach((c, i) => {
      const points = c.map((v) => project(v, angle)).map((p) => `${p.x},${p.y}`);
      circles.current[i]?.setAttribute('points', points.join(' '));
    });
    AXES.forEach((ends, i) =>
      ends.forEach((p, end) => {
        const at = project(BLOCH_VECTORS[p], angle);
        axes.current[i]?.setAttribute(`x${end + 1}`, String(at.x));
        axes.current[i]?.setAttribute(`y${end + 1}`, String(at.y));
      }),
    );
    POSITIONS.forEach((p, i) => {
      const at = project(BLOCH_VECTORS[p], angle);
      const dot = dots.current[i];
      dot?.setAttribute('cx', String(at.x));
      dot?.setAttribute('cy', String(at.y));
      dot?.setAttribute('r', String(7 + at.depth * 1.8));
      // Labels sit beside their dot, on the side away from the middle.
      const out = 22 / Math.max(1, Math.hypot(at.x, at.y));
      labels.current[i]?.setAttribute('x', String(at.x + at.x * out));
      labels.current[i]?.setAttribute('y', String(at.y + at.y * out + 4));
      labels.current[i]?.setAttribute('opacity', String(at.depth < -0.2 ? 0.55 : 1));
    });
  });
  return (
    <svg className="bloch-figure" viewBox="-140 -132 280 264" aria-hidden="true">
      <circle r={RADIUS} />
      {CIRCLES.map((_, i) => (
        <polyline key={i} ref={(el) => void (circles.current[i] = el)} />
      ))}
      {AXES.map(([p], i) => (
        <line key={p} ref={(el) => void (axes.current[i] = el)} />
      ))}
      {POSITIONS.map((p, i) => (
        <g key={p}>
          <circle
            ref={(el) => void (dots.current[i] = el)}
            style={{ fill: stateColors[p], stroke: 'none' }}
          />
          <text ref={(el) => void (labels.current[i] = el)}>{KET[p]}</text>
        </g>
      ))}
    </svg>
  );
}
