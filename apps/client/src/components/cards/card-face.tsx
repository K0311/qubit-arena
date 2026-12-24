import { boardLines, boardPoint, POSITIONS, type CardKind, type Side } from '@qa/engine';
import { en } from '../../i18n/en';
import { stateColors } from '../../theme/state-colors';
import { gateColors } from '../../theme/tokens';

type Point = { x: number; y: number };

const RADIUS = 80;
/** From the centre of a state dot to where a line starts, so the two do not touch. */
const GAP = 24;

const NODE_LABEL = { ZERO: '0', PLUS: '+', MINUS_I: '−i', ONE: '1', MINUS: '−', PLUS_I: 'i' };

/** A line from a to b, stopping `start` and `end` short of the points; an arrow gets a head. */
function Line({
  a,
  b,
  arrow = false,
  dashed = false,
  start = GAP,
  end = GAP,
  ...data
}: {
  a: Point;
  b: Point;
  arrow?: boolean;
  dashed?: boolean;
  start?: number;
  end?: number;
  'data-from'?: string;
  'data-to'?: string;
  'data-two-way'?: boolean;
}) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const at = (d: number) => ({ x: a.x + u.x * d, y: a.y + u.y * d });
  const p = at(start);
  const q = at(length - end);
  const back = at(length - end - 12);
  const line = arrow ? back : q;
  return (
    <g className={`card-face__line ${dashed ? 'is-dashed' : ''}`} {...data}>
      <line x1={p.x} y1={p.y} x2={line.x} y2={line.y} />
      {arrow && (
        <polygon
          points={[
            q,
            { x: back.x - u.y * 6.5, y: back.y + u.x * 6.5 },
            { x: back.x + u.y * 6.5, y: back.y - u.x * 6.5 },
          ]
            .map((v) => `${v.x},${v.y}`)
            .join(' ')}
        />
      )}
    </g>
  );
}

/**
 * What a card does to the ball, on the ring of six states. The moves come from the engine
 * (boardLines, computed from the gate matrices), so a card can never disagree with the rules.
 * Red sees the ring turned round, like the board.
 */
function StateRing({ kind, side }: { kind: CardKind; side: Side }) {
  const turn = side === 'RED' ? -1 : 1;
  const at = (p: (typeof POSITIONS)[number]): Point => {
    const { x, y } = boardPoint(p);
    return { x: turn * x * RADIUS, y: -turn * y * RADIUS };
  };
  const centre = { x: 0, y: 0 };
  return (
    <g transform="translate(184 358)">
      <circle className="card-face__ring" r={RADIUS} />
      {boardLines()
        .filter((l) => l.gate === kind)
        .map((l) => (
          <Line
            key={l.from}
            a={at(l.from)}
            b={at(l.to)}
            arrow={!l.twoWay}
            data-from={l.from}
            data-to={l.to}
            data-two-way={l.twoWay}
          />
        ))}
      {kind === 'I' && <circle className="card-face__still" r="6" />}
      {/* Measure (rules.md §3.3): from any superposition, through the middle, out to 0 or 1. */}
      {kind === 'MEASURE' &&
        POSITIONS.map((p) =>
          p === 'ZERO' || p === 'ONE' ? (
            <Line key={p} a={centre} b={at(p)} start={0} arrow />
          ) : (
            <Line key={p} a={at(p)} b={centre} end={0} dashed />
          ),
        )}
      {/* CNOT: what happens depends on the partner too, so only the target sign is drawn. */}
      {kind === 'CNOT' && (
        <>
          {POSITIONS.map((p) => (
            <Line key={p} a={at(p)} b={centre} end={22} dashed />
          ))}
          <path
            className="card-face__target"
            d="M-18 0a18 18 0 1 0 36 0a18 18 0 1 0-36 0M-14 0h28M0-14v28"
          />
        </>
      )}
      {POSITIONS.map((p) => {
        const { x, y } = at(p);
        return (
          <g key={p} transform={`translate(${x} ${y})`}>
            <circle r="20" fill={stateColors[p]} />
            <text className="card-face__state" y="7">
              {NODE_LABEL[p]}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** The big letter: Plex Sans made narrow and heavy, so that four letters still fit. */
function Letter({ kind }: { kind: CardKind }) {
  if (kind === 'SX') {
    return (
      <>
        <path className="card-face__root" d="M102 186l16-8 18 48 21-106h111" />
        <text
          className="card-face__letter"
          transform="translate(203 223) scale(.72 1)"
          fontSize="112"
        >
          X
        </text>
      </>
    );
  }
  const cnot = kind === 'CNOT';
  return (
    <text
      className="card-face__letter"
      transform={`translate(184 ${cnot ? 206 : 224}) scale(${cnot ? 0.62 : 0.74} 1)`}
      fontSize={cnot ? 82 : 128}
      letterSpacing={cnot ? 7 : 0}
    >
      {kind === 'MEASURE' ? 'M' : kind}
    </text>
  );
}

/**
 * The face of a gate card (ui-spec §8.1), drawn on 368 × 576 units so that it is sharp at every
 * size. Decoration for screen readers: whoever shows a face names the card.
 */
export function CardFace({
  kind,
  side = 'BLUE',
  caption = true,
}: {
  kind: CardKind;
  side?: Side;
  /** Off while something else, such as the preview, is shown in its place. */
  caption?: boolean;
}) {
  const text = en.cards[kind];
  return (
    <svg className="card-face" viewBox="0 0 368 576" aria-hidden="true">
      <rect className="card-face__body" x="3" y="3" width="362" height="570" rx="29" />
      <path fill={gateColors[kind]} d="M6 86V32A26 26 0 0 1 32 6H336A26 26 0 0 1 362 32V86Z" />
      <text className="card-face__family" x="38" y="55">
        {text.family}
      </text>
      <Letter kind={kind} />
      <StateRing kind={kind} side={side} />
      {caption && (
        <text className="card-face__caption" x="184" y="526">
          {text.caption}
        </text>
      )}
    </svg>
  );
}
