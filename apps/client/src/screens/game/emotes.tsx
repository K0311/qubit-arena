import { useEffect, useRef, useState } from 'react';
import type { PlayerId } from '@qa/engine';
import { EMOTES, type Emote } from '@qa/protocol';
import { en } from '../../i18n/en';
import { synth } from '../../lib/sound/synth';
import { send } from '../../net/connection';
import { useGame } from '../../state/store';

const FACE: Record<Emote, string> = {
  HELLO: '👋',
  GG: '🤝',
  NICE: '👍',
  WOW: '😮',
  OOPS: '😅',
  THINKING: '🤔',
};

/** How long a bubble stays by the sender's name. */
const BUBBLE_MS = 2800;

/** Quick emotes (rules.md §9): a fixed list, so the other team only ever sees these six. */
export function EmotePicker() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div className="emote-picker" ref={ref}>
      <button
        type="button"
        className="game-help"
        aria-label={en.emotes.open}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        data-testid="emote-open"
      >
        <span aria-hidden="true">😊</span>
      </button>
      {open && (
        <div className="emote-picker__menu panel" role="menu" aria-label={en.emotes.open}>
          {EMOTES.map((e) => (
            <button
              key={e}
              type="button"
              role="menuitem"
              onClick={() => {
                send({ type: 'EMOTE', emote: e });
                setOpen(false);
              }}
              data-testid={`emote-${e}`}
            >
              <span className="emote-picker__face" aria-hidden="true">
                {FACE[e]}
              </span>
              {en.emotes[e]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The newest emote from one seat, beside that player's chip, for a few seconds. */
export function EmoteBubble({ seat }: { seat: PlayerId }) {
  const latest = useGame((s) => {
    for (let i = s.emotes.length - 1; i >= 0; i--)
      if (s.emotes[i]!.from === seat) return s.emotes[i]!;
    return null;
  });
  const [shownId, setShownId] = useState<number | null>(null);
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (!latest || latest.id === seen.current) return;
    seen.current = latest.id;
    setShownId(latest.id);
    synth.play('pop');
    const t = setTimeout(() => setShownId(null), BUBBLE_MS);
    return () => clearTimeout(t);
  }, [latest]);
  if (!latest || shownId !== latest.id) return null;
  return (
    <div
      className="emote-bubble"
      role="status"
      key={latest.id}
      data-testid={`emote-bubble-${seat}`}
    >
      <span className="emote-bubble__face" aria-hidden="true">
        {FACE[latest.emote]}
      </span>
      {en.emotes[latest.emote]}
    </div>
  );
}
