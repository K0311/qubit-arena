import type { CardKind, Side, SingleGate } from '@qa/engine';
import type { HTMLAttributes } from 'react';
import { en } from '../../i18n/en';
import { CARD_LABEL } from '../../lib/format';
import { boardEffect } from '../../lib/gate-effects';
import { gateColors } from '../../theme/tokens';
import { CardFace } from './card-face';
import './cards.css';

/** Rotation axis per card for the small Bloch sphere (ui-spec §8.1 item 4). */
const AXIS: Partial<Record<CardKind, readonly [number, number, number]>> = {
  X: [1, 0, 0],
  SX: [1, 0, 0],
  Y: [0, 1, 0],
  Z: [0, 0, 1],
  S: [0, 0, 1],
  H: [Math.SQRT1_2, 0, Math.SQRT1_2],
};

/** Oblique projection: z up, y to the right, x toward the viewer (down-left). */
const project = ([x, y, z]: readonly [number, number, number], r: number) => ({
  px: (y - x * 0.45) * r,
  py: (-z + x * 0.3) * r,
});

function MiniBloch({ kind }: { kind: CardKind }) {
  const r = 26;
  const axis = AXIS[kind];
  const colour = gateColors[kind];
  const ends = axis
    ? [project(axis, r * 1.25), project([-axis[0], -axis[1], -axis[2]], r * 1.25)]
    : [];
  return (
    <svg className="gate-card__bloch" viewBox="-36 -36 72 72" aria-hidden="true">
      <circle r={r} className="gate-card__sphere" />
      <ellipse rx={r} ry={r * 0.3} className="gate-card__equator" />
      {(
        [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ] as const
      ).map((v, i) => {
        const p = project(v, r);
        return (
          <line key={i} x1={-p.px} y1={-p.py} x2={p.px} y2={p.py} className="gate-card__axis" />
        );
      })}
      {ends.length === 2 && (
        <line
          x1={ends[0]!.px}
          y1={ends[0]!.py}
          x2={ends[1]!.px}
          y2={ends[1]!.py}
          stroke={colour}
          strokeWidth={2.5}
          strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 3px ${colour})` }}
        />
      )}
      {kind === 'MEASURE' && (
        <path
          d="M-14,8 A16,16 0 0 1 14,8 M0,8 L9,-6"
          stroke={colour}
          strokeWidth={2.5}
          fill="none"
        />
      )}
      {kind === 'CNOT' && (
        <g stroke={colour} strokeWidth={2} fill="none">
          <line x1={0} y1={-14} x2={0} y2={14} />
          <circle cy={-14} r={3.5} fill={colour} />
          <circle cy={14} r={7} />
          <line x1={-7} y1={14} x2={7} y2={14} />
        </g>
      )}
    </svg>
  );
}

function effectText(kind: CardKind): string {
  if (kind === 'MEASURE' || kind === 'CNOT') return en.cards[kind].effect;
  return boardEffect(kind as SingleGate);
}

type GateCardProps = {
  kind: CardKind;
  size?: 'hand' | 'detail';
  selected?: boolean;
  /** Preview line shown on a selected hand card, e.g. "H → |+⟩". */
  previewLine?: string | null;
  previewNote?: string | null;
  disabled?: boolean;
  /** Whose way round the board is seen; the card turns its ring the same way. */
  side?: Side;
  onSelect?: () => void;
} & Omit<HTMLAttributes<HTMLElement>, 'onSelect'>;

/**
 * Gate card (ui-spec §8.1). Hand size is the card face alone, as a button; detail size (card
 * library) adds the text, the rotation axis and the board effect under the face.
 */
export function GateCard({
  kind,
  size = 'hand',
  selected = false,
  previewLine,
  previewNote,
  disabled,
  side,
  onSelect,
  className,
  ...rest
}: GateCardProps) {
  const text = en.cards[kind];
  const style = { '--gate': gateColors[kind] } as React.CSSProperties;
  if (size === 'detail') {
    return (
      <article className={`gate-card gate-card--detail ${className ?? ''}`} style={style} {...rest}>
        <CardFace kind={kind} />
        <span className="gate-card__name">{text.name}</span>
        <div className="gate-card__about">
          <MiniBloch kind={kind} />
          <p className="gate-card__text">{text.text}</p>
        </div>
        <div className="gate-card__effect">
          <span className="caption">{en.cards.effect}</span>
          <p className="ket">{effectText(kind)}</p>
        </div>
        <span className="gate-card__footer">{text.footer}</span>
      </article>
    );
  }
  return (
    <div className="gate-card-slot">
      <button
        type="button"
        className={`gate-card gate-card--hand${selected ? ' is-selected' : ''} ${className ?? ''}`}
        style={style}
        aria-pressed={selected}
        aria-label={`${text.name} (${CARD_LABEL[kind]})`}
        disabled={disabled}
        onClick={onSelect}
        {...rest}
      >
        <CardFace kind={kind} side={side} caption={!(selected && previewLine)} />
        {selected && previewLine && (
          <span className="gate-card__preview ket" data-testid="card-preview">
            {previewLine}
            {previewNote && <em>{previewNote}</em>}
          </span>
        )}
      </button>
      {/* Hover tip, not the full card: the 300 × 420 card covered the board's left side. Once the
          card is selected the board shows the move itself, so the tip goes away. */}
      {!selected && (
        <div className="gate-card__hover" aria-hidden="true">
          <GateTip kind={kind} />
        </div>
      )}
    </div>
  );
}

/** Compact hover tip for a hand card (ui-spec §8.1): name, description and board effect. */
function GateTip({ kind }: { kind: CardKind }) {
  const text = en.cards[kind];
  return (
    <div
      className="gate-tip"
      style={{ '--gate': gateColors[kind] } as React.CSSProperties}
      data-testid="gate-tip"
    >
      <div className="gate-tip__head">
        <GateTag kind={kind} />
        <span className="gate-tip__name">{text.name}</span>
      </div>
      <p className="gate-tip__text">{text.text}</p>
      <div className="gate-tip__effect">
        <span>{en.cards.effect}</span>
        <p className="ket">{effectText(kind)}</p>
      </div>
    </div>
  );
}

/** Card back for the deck and hidden hands (ui-spec §8.2). */
export function CardBack({ className }: { className?: string }) {
  return (
    <svg className={`card-back ${className ?? ''}`} viewBox="0 0 368 576" aria-hidden="true">
      <rect className="card-face__body" x="3" y="3" width="362" height="570" rx="29" />
      <g className="card-back__mark">
        <circle cx="184" cy="288" r="88" />
        <circle cx="184" cy="288" r="56" />
        <ellipse cx="184" cy="288" rx="28" ry="18" />
      </g>
    </svg>
  );
}

/** Small coloured gate tag, e.g. for the teammate's hand and the gate reference. */
export function GateTag({ kind }: { kind: CardKind }) {
  return (
    <span className="gate-tag" style={{ '--gate': gateColors[kind] } as React.CSSProperties}>
      {CARD_LABEL[kind]}
    </span>
  );
}

export { effectText };
