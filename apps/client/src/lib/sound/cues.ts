import type { Position } from '@qa/engine';
import type { Step } from '../anim/timeline';

/** Every sound the game makes (P-6.3). They are synthesised, so there are no audio files. */
export type SoundName =
  | 'whoosh'
  | 'land'
  | 'tap'
  | 'measure'
  | 'collapse'
  | 'fogIn'
  | 'fogOut'
  | 'touchdown'
  | 'kickoff'
  | 'dice'
  | 'turn'
  | 'tick'
  | 'win'
  | 'lose'
  | 'draw'
  | 'click'
  | 'pop';

export type Cue = { sound: SoundName; atMs: number; note?: Position };

/**
 * One note per square, all from the C major pentatonic scale, so any run of moves sounds like a
 * tune and a player can start to hear where the ball went.
 */
export const NOTE_HZ: Record<Position, number> = {
  ONE: 392.0, // G4
  MINUS: 440.0, // A4
  ZERO: 523.25, // C5
  PLUS_I: 587.33, // D5
  PLUS: 659.25, // E5
  MINUS_I: 783.99, // G5
};

/** Where the ball touches down in a hop, as a share of the step (timeline.ts `land`). */
const LAND_AT = 0.85;
/** The measurement shake ends here (timeline.ts), which is when the state collapses. */
const COLLAPSE_AT = 0.3;

/** The sounds for one animation step, timed from the moment the step starts on screen. */
export function cuesForStep(step: Step, durMs: number): Cue[] {
  const at = (share: number) => Math.round(durMs * share);
  switch (step.kind) {
    case 'hop':
      if (step.from === step.to) return [{ sound: 'tap', atMs: at(LAND_AT) }];
      return [
        { sound: 'whoosh', atMs: 0 },
        { sound: 'land', atMs: at(LAND_AT), note: step.to },
      ];
    case 'measure':
      return [
        { sound: 'measure', atMs: 0 },
        { sound: 'collapse', atMs: at(COLLAPSE_AT), note: step.to },
        { sound: 'land', atMs: at(LAND_AT), note: step.to },
      ];
    case 'fogIn':
      return [{ sound: 'fogIn', atMs: 0 }];
    case 'fogStay':
      return [{ sound: 'whoosh', atMs: 0 }];
    case 'fogOut':
      return [
        { sound: 'fogOut', atMs: 0 },
        { sound: 'land', atMs: at(LAND_AT), note: step.to },
      ];
    case 'kickoff':
      return [
        { sound: 'kickoff', atMs: 0 },
        { sound: 'land', atMs: at(LAND_AT), note: step.to },
      ];
    case 'touchdown':
      return [{ sound: 'touchdown', atMs: 0 }];
    case 'roll':
      return [{ sound: 'dice', atMs: 0 }];
  }
}
