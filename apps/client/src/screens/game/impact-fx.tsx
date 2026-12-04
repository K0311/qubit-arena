import { useEffect, useState, type RefObject } from 'react';
import type { AnimationPlayer } from '../../lib/anim/player';
import type { Step } from '../../lib/anim/timeline';

type Tone = 'blue' | 'red' | 'white' | 'violet';

/** One screen effect, timed from the start of its animation step. */
export type Impact =
  | { kind: 'shake'; atMs: number; strength: 'small' | 'big' }
  | { kind: 'flash'; atMs: number; tone: Tone }
  | { kind: 'burst'; atMs: number; tone: Tone };

/** The share of a measure step where the shake ends and the state collapses (timeline.ts). */
const COLLAPSE_AT = 0.3;

/**
 * Game feel on top of the board animation: what the board shows is unchanged, these only make
 * the big moments land. Reduce motion keeps the flashes (short and soft) and drops shake and
 * particles.
 */
export function impactsFor(step: Step, durMs: number, reduce: boolean): Impact[] {
  const out: Impact[] = [];
  switch (step.kind) {
    case 'touchdown': {
      const tone: Tone = step.side === 'BLUE' ? 'blue' : 'red';
      out.push({ kind: 'flash', atMs: 0, tone });
      if (!reduce) {
        out.push({ kind: 'shake', atMs: 0, strength: 'big' });
        out.push({ kind: 'burst', atMs: 0, tone });
      }
      break;
    }
    case 'measure': {
      const at = Math.round(durMs * COLLAPSE_AT);
      out.push({ kind: 'flash', atMs: at, tone: 'white' });
      if (!reduce) out.push({ kind: 'shake', atMs: at, strength: 'small' });
      break;
    }
    case 'fogIn':
      out.push({ kind: 'flash', atMs: 0, tone: 'violet' });
      break;
  }
  return out;
}

type Live = { id: number; impact: Impact };

const PARTICLES = 36;

/** Confetti flying out from the board centre in the scoring team's colour, with gold. */
function Burst({ tone, onDone }: { tone: Tone; onDone: () => void }) {
  const [parts] = useState(() =>
    Array.from({ length: PARTICLES }, (_, i) => {
      const angle = (i / PARTICLES) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 180 + Math.random() * 260;
      return {
        dx: Math.cos(angle) * dist,
        // Fly a little upward on average, then fall: feels like a celebration, not an explosion.
        dy: Math.sin(angle) * dist * 0.7 - 60,
        rot: Math.round(Math.random() * 720 - 360),
        delay: Math.round(Math.random() * 120),
        gold: i % 3 === 0,
      };
    }),
  );
  return (
    <div className={`impact-burst impact-burst--${tone}`} aria-hidden="true">
      {parts.map((p, i) => (
        <span
          key={i}
          className={p.gold ? 'is-gold' : undefined}
          style={
            {
              '--dx': `${p.dx}px`,
              '--dy': `${p.dy}px`,
              '--rot': `${p.rot}deg`,
              animationDelay: `${p.delay}ms`,
            } as React.CSSProperties
          }
          onAnimationEnd={i === 0 ? onDone : undefined}
        />
      ))}
    </div>
  );
}

/**
 * Plays flashes and confetti over the board and shakes the board element itself, each when its
 * animation step really starts on screen (AnimationPlayer.onStart), so effects never run ahead of
 * the ball.
 */
export function ImpactFx({
  player,
  reduce,
  boardRef,
}: {
  player: AnimationPlayer;
  reduce: boolean;
  boardRef: RefObject<HTMLElement | null>;
}) {
  const [live, setLive] = useState<Live[]>([]);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let next = 0;
    const fire = (impact: Impact) => {
      if (impact.kind === 'shake') {
        const el = boardRef.current;
        if (!el) return;
        const cls = `is-shaking-${impact.strength}`;
        el.classList.remove('is-shaking-small', 'is-shaking-big');
        // Restart the CSS animation if the same shake comes twice in a row.
        void el.offsetWidth;
        el.classList.add(cls);
        const t = setTimeout(() => el.classList.remove(cls), 600);
        timers.add(t);
        return;
      }
      const id = ++next;
      setLive((all) => [...all, { id, impact }].slice(-6));
      if (impact.kind === 'flash') {
        const t = setTimeout(() => setLive((all) => all.filter((l) => l.id !== id)), 900);
        timers.add(t);
      }
    };
    const off = player.onStart((step, dur) => {
      for (const impact of impactsFor(step, dur, reduce)) {
        // onStart can run while React renders the board, so state changes wait a tick.
        const t = setTimeout(() => fire(impact), impact.atMs);
        timers.add(t);
      }
    });
    return () => {
      off();
      for (const t of timers) clearTimeout(t);
    };
  }, [player, reduce, boardRef]);

  const remove = (id: number) => setLive((all) => all.filter((l) => l.id !== id));
  return (
    <div className="impact-layer" aria-hidden="true">
      {live.map(({ id, impact }) =>
        impact.kind === 'flash' ? (
          <div
            key={id}
            className={`impact-flash impact-flash--${impact.tone}${reduce ? ' is-soft' : ''}`}
            data-testid={`impact-flash-${impact.tone}`}
          />
        ) : impact.kind === 'burst' ? (
          <Burst key={id} tone={impact.tone} onDone={() => remove(id)} />
        ) : null,
      )}
    </div>
  );
}
