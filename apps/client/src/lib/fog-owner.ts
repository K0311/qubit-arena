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

/**
 * Colours of the 3D fog cloud's points for a Team fog owner (rules.md §4.4), or null for Solo,
 * which keeps its nebula mix. The points add up, so deep team colours are used: light ones
 * blow out to white. A shared fog is purple only, the same colour the 2D board and label use.
 */
export function fogCloudPalette(owner: FogOwner | null | undefined): string[] | null {
  if (owner === 'BLUE') return [colors.teamBlue, colors.teamBlue, colors.accentPurple];
  if (owner === 'RED') return [colors.teamRed, colors.teamRed, colors.accentPurple];
  if (owner === 'BOTH')
    return [colors.accentPurpleDeep, colors.accentPurpleDeep, colors.accentPurple];
  return null;
}
