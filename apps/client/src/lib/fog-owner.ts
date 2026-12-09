import type { FogOwner } from '@qa/engine';
import { en } from '../i18n/en';
import { colors } from '../theme/tokens';

/**
 * Team fog colour and words (rules.md §4.4): blue, red, or purple for both, always with a text
 * label too so colour is never the only cue. Solo and a fog without an owner keep purple.
 */
export function fogLook(owner: FogOwner | null | undefined): { color: string; label: string } {
  if (owner === 'BLUE') return { color: colors.teamBlueSoft, label: en.game.fogOwner.BLUE };
  if (owner === 'RED') return { color: colors.teamRedSoft, label: en.game.fogOwner.RED };
  if (owner === 'BOTH') return { color: colors.accentPurple, label: en.game.fogOwner.BOTH };
  return { color: colors.accentPurple, label: en.game.fogOwner.NONE };
}
