import { describe, expect, it } from 'vitest';
import { litColor, stateColors } from './state-colors';

describe('litColor', () => {
  it('softens the colours; black and white stay', () => {
    expect(litColor('#000000')).toBe('rgb(0, 0, 0)');
    expect(litColor('#FFFFFF')).toBe('rgb(255, 255, 255)');
    expect(litColor(stateColors.PLUS)).toBe('rgb(242, 76, 168)');
  });
});
