import type { CardKind, Side, SingleGate } from '@qa/engine';
import type { HTMLAttributes } from 'react';
import { en } from '../../i18n/en';
import { CARD_LABEL } from '../../lib/format';
import { boardEffect } from '../../lib/gate-effects';
import { gateColors } from '../../theme/tokens';
import { CardFace } from './card-face';
import './cards.css';

function effectText(kind: CardKind): string {
  if (kind === 'MEASURE' || kind === 'CNOT') return en.cards[kind].effect;
  return boardEffect(kind as SingleGate);
}

type GateCardProps = {
  kind: CardKind;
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
 * Hand card (ui-spec §8.1): the card face alone, as a button.
 */
export function GateCard({
  kind,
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
