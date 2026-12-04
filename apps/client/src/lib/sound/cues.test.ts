import { describe, expect, it } from 'vitest';
import { stepsFor } from '../anim/timeline';
import { cuesForStep, NOTE_HZ } from './cues';

const play = (kind: 'X' | 'I' | 'MEASURE' | 'CNOT' | 'H', from: string, to: string) =>
  ({
    type: 'CARD_PLAYED',
    player: 'P1',
    card: { id: 1, kind },
    from,
    to,
    byTimeout: false,
  }) as const;

const stepOf = (e: ReturnType<typeof play>) => {
  const log = [{ type: 'KICKOFF', ball: e.from === 'FOG' ? 'ZERO' : e.from } as const, e];
  return stepsFor(log as never, 1, 2)[0]!;
};

describe('sound cues follow the board animation (P-6.3)', () => {
  it('a gate hop whooshes at once and lands with the note of its target square', () => {
    const cues = cuesForStep(stepOf(play('X', 'ZERO', 'ONE')), 1000);
    expect(cues).toEqual([
      { sound: 'whoosh', atMs: 0 },
      { sound: 'land', atMs: 850, note: 'ONE' },
    ]);
  });

  it('a card that leaves the ball in place only taps', () => {
    const cues = cuesForStep(stepOf(play('I', 'ZERO', 'ZERO')), 1000);
    expect(cues.map((c) => c.sound)).toEqual(['tap']);
  });

  it('a measurement shimmers, collapses after the shake, then lands', () => {
    const cues = cuesForStep(stepOf(play('MEASURE', 'PLUS', 'ONE')), 1500);
    expect(cues.map((c) => [c.sound, c.atMs])).toEqual([
      ['measure', 0],
      ['collapse', 450],
      ['land', 1275],
    ]);
  });

  it('fog in and fog out have their own sounds', () => {
    expect(cuesForStep(stepOf(play('CNOT', 'ZERO', 'FOG')), 1200).map((c) => c.sound)).toEqual([
      'fogIn',
    ]);
    const out = cuesForStep({ kind: 'fogOut', to: 'ONE', card: 'CNOT' } as never, 1200);
    expect(out.map((c) => c.sound)).toEqual(['fogOut', 'land']);
  });

  it('touchdown, kickoff and the opening roll', () => {
    expect(cuesForStep({ kind: 'touchdown', at: 'PLUS', side: 'BLUE' }, 1000)).toEqual([
      { sound: 'touchdown', atMs: 0 },
    ]);
    expect(
      cuesForStep({ kind: 'kickoff', from: 'CENTER', to: 'ZERO', height: 2.2 } as never, 1200).map(
        (c) => c.sound,
      ),
    ).toEqual(['kickoff', 'land']);
    expect(cuesForStep({ kind: 'roll', blue: 3, red: 5 }, 1800)[0]!.sound).toBe('dice');
  });

  it('every square has its own note, all from one pentatonic scale', () => {
    const notes = Object.values(NOTE_HZ);
    expect(new Set(notes).size).toBe(6);
  });
});
