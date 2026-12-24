import { useMemo } from 'react';
import {
  boardEdges,
  boardPoint,
  END_ZONE,
  POSITIONS,
  type BallPosition,
  type FogOwner,
  type BoardEdge,
  type Position,
  type Side,
} from '@qa/engine';
import { en } from '../../i18n/en';
import { CARD_LABEL, KET } from '../../lib/format';
import { fogLook } from '../../lib/fog-owner';
import type { MovePreview } from '../../lib/preview';
import type { Frame, Spot } from '../../lib/anim/timeline';
import { colors } from '../../theme/tokens';
import { stateColors } from '../../theme/state-colors';
import './board.css';

/** Board radius and dome radius in SVG units (Blender ratio 4.6 : 0.72 ≈ 68 : 11). */
const R = 68;
const DOME = 12;
const EDGES = boardEdges();

export type EdgeRef = { readonly from: Position; readonly to: Position };

export type Board2DProps = {
  ball: BallPosition;
  /** Whose end zone sits at the top: the viewer's side; spectators use Blue (ui-spec §7.2). */
  orientation: Side;
  /** Edges reachable from the ball with a card in the viewer's hand. */
  playable?: readonly EdgeRef[];
  preview?: MovePreview | null;
  showLabels?: boolean;
  /** Cosmetic only (visual-design §3, ui-spec §12). */
  ballShape?: 'football' | 'heart' | 'star';
  /** Swirl brightness and opacity in % (ui-spec §12). */
  swirl?: number;
  /** A copy for show only (the 3D board's minimap): no test ids, hidden from screen readers. */
  decorative?: boolean;
  /** Animation frame (visual-design §4). Without it the ball sits where the server put it. */
  frame?: Frame;
  /** Team: whose partners share the fog (rules.md §4.4); tints the cloud and labels it. */
  fogOwner?: FogOwner | null;
};

const matches = (e: BoardEdge, m: EdgeRef) =>
  (e.a === m.from && e.b === m.to) || (!e.directed && e.a === m.to && e.b === m.from);

const zoneOf = (p: Position): Side | null =>
  END_ZONE.BLUE === p ? 'BLUE' : END_ZONE.RED === p ? 'RED' : null;

/**
 * 2D top view of the board (visual-design §2–§3, ui-spec §7.2). Every position comes from
 * boardPoint() and every edge from boardEdges(); nothing about the board is typed by hand.
 */
export function Board2D({
  ball,
  orientation,
  playable = [],
  preview = null,
  showLabels = true,
  ballShape = 'football',
  swirl = 100,
  decorative = false,
  frame,
  fogOwner = null,
}: Board2DProps) {
  const fog = fogLook(fogOwner);
  // ui-spec §14 test ids must exist once per page, on the board people play on.
  const tid = (id: string) => (decorative ? undefined : id);
  const flip = orientation === 'RED' ? -1 : 1;
  const pt = useMemo(() => {
    const out = {} as Record<Position, { x: number; y: number }>;
    for (const p of POSITIONS) {
      const b = boardPoint(p);
      // boardPoint has y up; SVG has y down. Red sees the board turned 180°.
      out[p] = { x: b.x * R * flip, y: -b.y * R * flip };
    }
    return out;
  }, [flip]);

  const inFog = ball === 'FOG';
  // SVG units per board unit (Blender path radius 4.6 ↔ R), for the hop height.
  const UNIT = R / 4.6;
  const spot = (sp: Spot) => (sp === 'CENTER' ? { x: 0, y: 0 } : pt[sp]);
  const f = frame;
  const drawn = f
    ? (() => {
        const a = spot(f.from);
        const b = spot(f.to);
        const base = (sp: Spot) => (sp === 'CENTER' ? 0 : DOME + 2);
        const lift = base(f.from) + (base(f.to) - base(f.from)) * f.p + f.lift * UNIT;
        return {
          x: a.x + (b.x - a.x) * f.p + f.shake * 2.5 * Math.sin(performance.now() / 14),
          y: a.y + (b.y - a.y) * f.p - lift,
          visible: f.visible,
          spin: (f.spin * 180) / Math.PI,
        };
      })()
    : inFog
      ? null
      : { x: pt[ball].x, y: pt[ball].y - DOME - 2, visible: true, spin: 0 };
  const fogAmount = f ? f.fog : inFog ? 1 : 0;
  const animating = !!f && (f.p < 1 || f.lift > 0 || f.shake > 0);

  return (
    <svg
      // With moves to show, the other lines fade so the playable paths stand out.
      className={`board2d${decorative ? ' board2d--map' : ''}${playable.length > 0 ? ' has-playable' : ''}`}
      // The minimap has no end zone labels at the sides, so it can sit closer.
      viewBox={decorative ? '-98 -96 196 196' : '-160 -100 320 200'}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'Board'}
      aria-hidden={decorative || undefined}
      data-orientation={orientation}
    >
      <defs>
        <filter id="b-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="b-fog" x="-60%" y="-60%" width="220%" height="220%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="18" />
          <feGaussianBlur stdDeviation="5" />
        </filter>
        {POSITIONS.map((p) => (
          <radialGradient key={p} id={`b-dome-${p}`} cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="28%" stopColor={stateColors[p]} />
            <stop offset="100%" stopColor={stateColors[p]} stopOpacity="0.55" />
          </radialGradient>
        ))}
        {[...POSITIONS, 'gold' as const].map((p) => (
          <marker
            key={p}
            id={`b-arrow-${p}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill={p === 'gold' ? colors.accentGold : stateColors[p]} />
          </marker>
        ))}
        {EDGES.map((e, i) => (
          <linearGradient
            key={i}
            id={`b-edge-${i}`}
            gradientUnits="userSpaceOnUse"
            x1={pt[e.a].x}
            y1={pt[e.a].y}
            x2={pt[e.b].x}
            y2={pt[e.b].y}
          >
            <stop offset="0%" stopColor={stateColors[e.a]} />
            <stop offset="100%" stopColor={stateColors[e.b]} />
          </linearGradient>
        ))}
      </defs>

      <g className="board2d__swirl" aria-hidden="true" style={{ opacity: swirl / 100 }}>
        {[0, 1, 2].map((layer) => (
          <g key={layer} className={`board2d__swirl-layer board2d__swirl-layer--${layer}`}>
            {POSITIONS.map((p, k) => (
              <ellipse
                key={p}
                rx={R + 6 + ((k * 7 + layer * 5) % 13)}
                ry={R - 4 - ((k * 5 + layer * 3) % 9)}
                transform={`rotate(${k * 30 + layer * 17})`}
                stroke={stateColors[p]}
              />
            ))}
          </g>
        ))}
      </g>

      <g className="board2d__edges">
        {EDGES.map((e, i) => {
          const a = pt[e.a];
          const b = pt[e.b];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy);
          const ux = dx / len;
          const uy = dy / len;
          const gap = DOME + 3;
          const lit = preview?.edge ? matches(e, preview.edge) : false;
          const canPlay = playable.some((m) => matches(e, m));
          // Lines through the centre cross each other there, so their label sits near one end.
          const through = Math.hypot((a.x + b.x) / 2, (a.y + b.y) / 2) < 5;
          const t = through ? 0.3 : 0.5;
          const lx = a.x + dx * t - uy * 6;
          const ly = a.y + dy * t + ux * 6;
          return (
            <g
              key={i}
              className={`board2d__edge${canPlay ? ' is-playable' : ''}${lit ? ' is-preview' : ''}`}
              data-edge={`${e.a}-${e.b}`}
            >
              <line
                x1={a.x + ux * gap}
                y1={a.y + uy * gap}
                x2={b.x - ux * gap}
                y2={b.y - uy * gap}
                stroke={lit ? colors.accentGold : `url(#b-edge-${i})`}
                markerEnd={e.directed ? `url(#b-arrow-${lit ? 'gold' : e.b})` : undefined}
              />
              {showLabels && (
                <text x={lx} y={ly} className="board2d__edge-label">
                  {e.gates.map((g) => CARD_LABEL[g]).join(' ')}
                </text>
              )}
            </g>
          );
        })}
      </g>

      <g className="board2d__nodes">
        {POSITIONS.map((p, k) => {
          const { x, y } = pt[p];
          const zone = zoneOf(p);
          const team = zone === 'BLUE' ? colors.teamBlueSoft : colors.teamRedSoft;
          const isTarget = preview?.targets.includes(p) ?? false;
          const here = ball === p;
          const cls = [
            'board2d__node',
            here && 'has-ball',
            isTarget && 'is-target',
            inFog && 'is-confused',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <g key={p} transform={`translate(${x} ${y})`}>
              <g
                className={cls}
                data-testid={tid(`board-node-${p}`)}
                style={{ animationDelay: `${-k * 0.7}s` }}
              >
                <ellipse
                  className="board2d__ring"
                  cy={DOME * 0.55}
                  rx={DOME + 4}
                  ry={4.5}
                  stroke={here ? colors.accentGold : stateColors[p]}
                />
                {zone && (
                  <ellipse
                    className="board2d__ring board2d__ring--zone"
                    cy={DOME * 0.55}
                    rx={DOME + 8}
                    ry={7}
                    stroke={team}
                  />
                )}
                <circle
                  r={DOME}
                  fill={`url(#b-dome-${p})`}
                  filter={here || isTarget ? 'url(#b-glow)' : undefined}
                />
                <g className="board2d__eyes" style={{ animationDelay: `${(k * 1.3) % 4}s` }}>
                  {here ? (
                    <text className="board2d__happy" y={1.5}>
                      {'> <'}
                    </text>
                  ) : (
                    <>
                      <ellipse cx={-3.6} cy={-1.5} rx={1.7} ry={2.6} />
                      <ellipse cx={3.6} cy={-1.5} rx={1.7} ry={2.6} />
                    </>
                  )}
                </g>
                <text className="board2d__ket" y={DOME + 11} fill={stateColors[p]}>
                  {KET[p]}
                </text>
              </g>
              {zone && (
                <text
                  className="board2d__zone-label"
                  y={y < 0 ? -DOME - 10 : DOME + 19}
                  fill={team}
                >
                  {en.game.endzoneLabel(zone)}
                </text>
              )}
            </g>
          );
        })}
      </g>

      {preview && preview.targets.length > 0 && (
        <g data-testid={tid('preview-target')} data-positions={preview.targets.join(' ')}>
          {preview.targets.map((p) => (
            <circle key={p} className="board2d__target" cx={pt[p].x} cy={pt[p].y} r={DOME + 5} />
          ))}
        </g>
      )}

      {fogAmount > 0.01 && (
        <g
          className="board2d__fog"
          style={{ opacity: fogAmount, transform: `scale(${0.3 + 0.7 * fogAmount})` }}
        >
          <circle r={46} fill={fog.color} filter="url(#b-fog)" opacity={0.55} />
          <circle r={30} cx={10} cy={-6} fill="#ED298C" filter="url(#b-fog)" opacity={0.35} />
          <circle
            r={26}
            cx={-14}
            cy={8}
            fill={colors.accentCyan}
            filter="url(#b-fog)"
            opacity={0.25}
          />
        </g>
      )}
      {decorative && inFog && (
        <text className="board2d__fog-word" y={3} textAnchor="middle">
          {en.game.fogOwner.NONE}
        </text>
      )}
      {/* Test hooks follow the server state, never the animation (ui-spec §14). */}
      {inFog ? (
        <g data-testid={tid('fog')} data-fog="true" data-owner={fogOwner ?? undefined}>
          {fogOwner && (
            // Colour is never the only cue: Team says whose fog it is in words (rules.md §4.4).
            <text className="board2d__fog-label" y={4} textAnchor="middle" fill={fog.color}>
              {fog.label}
            </text>
          )}
        </g>
      ) : (
        <g data-testid={tid('ball')} data-position={ball} />
      )}

      {drawn && drawn.visible && (
        <g
          className={`board2d__ball${animating ? ' is-animating' : ''}`}
          style={{ transform: `translate(${drawn.x}px, ${drawn.y}px) rotate(${drawn.spin}deg)` }}
        >
          <ellipse className="board2d__ball-glow" cy={DOME + 2} rx={DOME + 3} ry={4} />
          <g className={`board2d__token board2d__token--${ballShape}`} data-shape={ballShape}>
            {ballShape === 'heart' ? (
              <path
                d="M0,5 C-9,-1 -6,-8 0,-3.5 C6,-8 9,-1 0,5 Z"
                fill="#FF4F7B"
                stroke="#B0173F"
                strokeWidth={0.8}
              />
            ) : ballShape === 'star' ? (
              <path
                d="M0,-7 L2,-2.2 7,-2.2 3,1 4.5,6 0,3 -4.5,6 -3,1 -7,-2.2 -2,-2.2 Z"
                fill={colors.accentGold}
                stroke="#C08A00"
                strokeWidth={0.6}
              />
            ) : (
              <>
                <ellipse rx={8} ry={5} fill="#8B4A22" stroke="#4A230E" strokeWidth={0.8} />
                <path
                  d="M-6,-1.6 Q0,-4 6,-1.6"
                  stroke="#fff"
                  strokeWidth={0.6}
                  fill="none"
                  opacity={0.7}
                />
                <line x1={-3} y1={0} x2={3} y2={0} stroke="#fff" strokeWidth={0.9} />
                {[-2, -0.7, 0.7, 2].map((lx) => (
                  <line
                    key={lx}
                    x1={lx}
                    y1={-1.2}
                    x2={lx}
                    y2={1.2}
                    stroke="#fff"
                    strokeWidth={0.6}
                  />
                ))}
              </>
            )}
          </g>
        </g>
      )}
    </svg>
  );
}
