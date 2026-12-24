import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { mulberry32 } from '@qa/engine';
import { useReduceMotion } from '../lib/use-reduce-motion';
import { startSky, type Sky } from './sky/sky-renderer';

/** Star layer as one box-shadow list; seeded so it looks the same on every load. */
function starField(seed: number, count: number, maxSize: number): string {
  const rng = mulberry32(seed);
  const stars: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = Math.round(rng.next() * 2000);
    const y = Math.round(rng.next() * 2000);
    const size = rng.next() < 0.85 ? 0 : Math.round(rng.next() * maxSize);
    const alpha = (0.35 + rng.next() * 0.65).toFixed(2);
    stars.push(`${x}px ${y}px 0 ${size}px rgba(255,255,255,${alpha})`);
  }
  return stars.join(',');
}

/** The CSS sky, for browsers without a graphics card to draw the real one. */
function StillSky() {
  const faint = useMemo(() => starField(7, 420, 0), []);
  const bright = useMemo(() => starField(11, 90, 1), []);
  return (
    <>
      <div className="space-bg__band" />
      <div className="space-bg__stars" style={{ boxShadow: faint }} />
      <div className="space-bg__stars space-bg__stars--bright" style={{ boxShadow: bright }} />
    </>
  );
}

/** SVG, not a CSS mask: over the canvas, Chromium painted parts of the masked layer solid black. */
function Grid({ sideways }: { sideways: boolean }) {
  return (
    <svg className="space-bg__grid">
      <defs>
        <pattern id="sky-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 .5H.5V32" />
        </pattern>
        <linearGradient id="sky-grid-fade" x2={sideways ? 1 : 0} y2={sideways ? 0 : 1}>
          <stop offset={sideways ? '26%' : '14%'} stopColor="#fff" />
          <stop offset={sideways ? '52%' : '34%'} stopColor="#000" />
        </linearGradient>
        <mask id="sky-grid-mask">
          <rect width="100%" height="100%" fill="url(#sky-grid-fade)" />
        </mask>
      </defs>
      <rect width="100%" height="100%" fill="url(#sky-grid)" mask="url(#sky-grid-mask)" />
    </svg>
  );
}

/**
 * Backdrop of every screen (ui-spec §2.4): the sky and the notebook lines. One canvas for the whole
 * app, outside the routes, so the stars do not jump when the screen changes. The 3D board is
 * transparent and shows this sky too.
 */
export function SpaceBackground() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sky = useRef<Sky | null>(null);
  const [live, setLive] = useState(false);
  const motion = !useReduceMotion();
  const firstMotion = useRef(motion);
  const { pathname } = useLocation();
  const inGame = pathname.startsWith('/game') || pathname.startsWith('/tutorial');

  useEffect(() => {
    if (canvas.current) sky.current = startSky(canvas.current, firstMotion.current);
    setLive(sky.current !== null);
    return () => sky.current?.stop();
  }, []);
  useEffect(() => sky.current?.setMotion(motion), [motion]);

  return (
    <div className="space-bg" aria-hidden="true">
      {!live && <StillSky />}
      <canvas ref={canvas} className="space-bg__sky" hidden={!live} />
      {/* On the main menu the lines sit behind the text and fade out before the board. */}
      <Grid sideways={pathname === '/'} />
      {!inGame && <div className="space-bg__rule" />}
    </div>
  );
}
