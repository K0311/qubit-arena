import { describe, expect, it } from 'vitest';
import { applyCnot, teamState, type GameEvent } from '@qa/engine';
import { stepsFor, sampleStep } from './anim/timeline';
import { buildLog } from './game-log';
import { previewMove } from './preview';
import { describeState, formatPair } from './quantum-format';
import { replayStates } from './replay';

// Team mode: three qubits, CNOT uses the player's own side's partner (rules.md §3.4, §4).
const blueFog = applyCnot(teamState('PLUS', 'PLUS', 'ZERO'), 'BLUE');

describe('Team three qubits on the client', () => {
  it('preview: Blue’s CNOT frees Blue’s fog; Red’s keeps the ball in it', () => {
    expect(previewMove(blueFog, 'CNOT', 'BLUE').targets).toEqual(['ZERO']);
    const red = previewMove(blueFog, 'CNOT', 'RED');
    expect(red.targets).toEqual([]);
    expect(red.line).toMatch(/fog/i);
  });

  it('preview: kickback names the mover’s own partner', () => {
    const minus = teamState('PLUS', 'PLUS', 'MINUS');
    expect(previewMove(minus, 'CNOT', 'RED').line).toContain('|−⟩');
  });

  it('state text uses |b r f⟩ and shows the three-way fog', () => {
    const both = applyCnot(blueFog, 'RED');
    // Blue partner and ball in a Bell pair (b = f), Red partner |+⟩ (r = 0 or 1).
    expect(formatPair(blueFog)).toBe('(|000⟩ + |010⟩ + |101⟩ + |111⟩) / 2');
    const d = describeState(both);
    expect(d.single).toBeNull();
    expect(d.partner2Bloch).not.toBeNull();
    expect(Math.hypot(...d.partnerBloch)).toBeLessThan(1e-9);
    expect(Math.hypot(...d.partner2Bloch!)).toBeLessThan(1e-9);
    expect(d.p0).toBeCloseTo(0.5, 9);
  });

  const log: GameEvent[] = [
    { type: 'KICKOFF', ball: 'ZERO' },
    {
      type: 'CARD_PLAYED',
      player: 'P1',
      card: { id: 1, kind: 'CNOT' },
      from: 'ZERO',
      to: 'FOG',
      byTimeout: false,
    },
    {
      type: 'CARD_PLAYED',
      player: 'P3',
      card: { id: 2, kind: 'CNOT' },
      from: 'FOG',
      to: 'FOG',
      byTimeout: false,
    },
  ];

  it('replay uses each player’s side partner', () => {
    const states = replayStates(log, 'TEAM');
    expect(states[0]).toHaveLength(8);
    // P1 (Blue) then P3 (Red): the fog belongs to both.
    const last = states[2]!;
    expect(describeState(last).partner2Bloch).not.toBeNull();
    expect(buildLog(log, 'TEAM').map((r) => r.result)).toHaveLength(3);
  });

  it('animation: the Red partner sinks into the fog on Red’s CNOT, Blue stays entangled', () => {
    const [step] = stepsFor(log, 2, 3, 'TEAM');
    expect(step!.kind).toBe('fogStay');
    const start = sampleStep(step!, 0);
    const end = sampleStep(step!, 1);
    start.partner2.forEach((x, i) => expect(x).toBeCloseTo([1, 0, 0][i]!, 9));
    expect(Math.hypot(...end.partner2)).toBeLessThan(1e-9);
    expect(Math.hypot(...end.partner)).toBeLessThan(1e-9);
  });
});
