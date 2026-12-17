import { describe, expect, it } from 'vitest';
import { colors } from '../theme/tokens';
import { fogCloudPalette, fogLook } from './fog-owner';

// rules.md §4.4: the Team fog is blue (Blue partner), red (Red partner) or purple (both),
// always with a text label too.
describe('Team fog owner colour', () => {
  it('labels and tints each owner', () => {
    expect(fogLook('BLUE')).toEqual({ color: colors.teamBlueSoft, label: 'fog (Blue)' });
    expect(fogLook('RED')).toEqual({ color: colors.teamRedSoft, label: 'fog (Red)' });
    expect(fogLook('BOTH')).toEqual({ color: colors.accentPurple, label: 'fog (both)' });
    expect(fogLook(null).label).toBe('fog');
  });

  it('the 3D cloud for a shared fog is purple only, never blue or red', () => {
    const palette = fogCloudPalette('BOTH') ?? [];
    expect(palette).toHaveLength(3);
    for (const hex of palette)
      expect([colors.accentPurple, colors.accentPurpleDeep]).toContain(hex);
  });

  it('the 3D cloud of one team uses that team colour', () => {
    expect(fogCloudPalette('BLUE')).toContain(colors.teamBlue);
    expect(fogCloudPalette('BLUE')).not.toContain(colors.teamRed);
    expect(fogCloudPalette('RED')).toContain(colors.teamRed);
    expect(fogCloudPalette('RED')).not.toContain(colors.teamBlue);
  });
});
