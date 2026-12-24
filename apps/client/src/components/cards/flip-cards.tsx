import { useState } from 'react';
import { CARD_KINDS, type CardKind, type DeckCounts, type Side } from '@qa/engine';
import { CardFace } from './card-face';
import { effectText } from './gate-card';
import { en } from '../../i18n/en';
import { gateColors } from '../../theme/tokens';

/** The board moves of a card, one per line. Single gates come from the engine's matrices. */
function moveLines(kind: CardKind): readonly string[] {
  if (kind === 'MEASURE' || kind === 'CNOT') return en.cards[kind].back;
  return effectText(kind).split(/ · |, (?=\|[^,]*[↔→])/);
}

/**
 * The nine cards; a click turns one over to its moves and how many the deck holds. Used in the
 * gate reference window (ui-spec §7.6) and the card library (§8).
 */
export function FlipCards({
  deckCounts,
  side,
  testId = 'flip',
}: {
  deckCounts: DeckCounts;
  /** Whose way round the board is drawn on the cards. */
  side?: Side;
  /** Each card gets this and its kind as its test id. */
  testId?: string;
}) {
  const [flipped, setFlipped] = useState<readonly CardKind[]>([]);
  const t = en.flipCard;
  return (
    <div className="flip-grid">
      {CARD_KINDS.map((k) => {
        const on = flipped.includes(k);
        const c = en.cards[k];
        const moves = moveLines(k);
        return (
          <button
            key={k}
            type="button"
            className={`flip${on ? ' is-flipped' : ''}`}
            style={{ '--gate': gateColors[k] } as React.CSSProperties}
            aria-pressed={on}
            aria-label={
              on
                ? `${c.name}. ${c.text} ${moves.join('. ')}. ${t.inDeck(deckCounts[k])}`
                : t.show(c.name)
            }
            data-testid={`${testId}-${k}`}
            onClick={() => setFlipped(on ? flipped.filter((x) => x !== k) : [...flipped, k])}
          >
            <span className="flip__inner">
              <span className="flip__front">
                <CardFace kind={k} side={side} />
              </span>
              <span className="flip__back">
                <span className="flip__band">{c.family}</span>
                <span className="flip__body">
                  <strong>{c.name}</strong>
                  <em>{c.text}</em>
                  <span className="flip__moves">
                    {moves.map((m) => (
                      <span key={m}>{m}</span>
                    ))}
                  </span>
                </span>
                <span className="flip__foot">
                  <span>{t.inDeck(deckCounts[k])}</span>
                  <span>{t.back}</span>
                </span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
