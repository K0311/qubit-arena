import { useEffect, useState } from 'react';
import type { BallPosition, FogOwner } from '@qa/engine';
import { en } from '../../i18n/en';
import { fogLook } from '../../lib/fog-owner';

/**
 * Team games only (rules.md §13, decided 10 Dec 2026): the first time the ball enters the fog,
 * explain that each side has its own partner, so only the owner's CNOT (or a Measure) frees it.
 * Shown once per game; closes by hand or when the ball leaves the fog.
 */
export function TeamFogTip({
  ball,
  owner,
  enabled,
}: {
  ball: BallPosition;
  owner: FogOwner | null;
  enabled: boolean;
}) {
  const [state, setState] = useState<'waiting' | 'open' | 'done'>('waiting');
  const inFog = ball === 'FOG';
  useEffect(() => {
    if (state === 'waiting' && inFog) setState('open');
    if (state === 'open' && !inFog) setState('done');
  }, [state, inFog]);
  if (!enabled || state !== 'open') return null;
  const t = en.game.teamFogTip;
  return (
    <aside className="team-fog-tip panel panel--cyan" role="note" data-testid="team-fog-tip">
      <strong>{t.title}</strong>
      <p>
        {owner && <span style={{ color: fogLook(owner).color }}>{fogLook(owner).label} · </span>}
        {t.text}
      </p>
      <button type="button" className="team-fog-tip__close" onClick={() => setState('done')}>
        {t.close}
      </button>
    </aside>
  );
}
