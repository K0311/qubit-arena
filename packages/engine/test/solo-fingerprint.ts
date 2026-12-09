import { botAction, type BotLevel } from '../src/bot';
import { applyAction, createGame, defaultConfig } from '../src/game';
import { mulberry32 } from '../src/rng';
import { FIRST_PLAYER } from '../src/seats';
import type { GameState, PlayerId } from '../src/types';

const seatToAct = (s: GameState): PlayerId =>
  s.phase === 'PLAYING'
    ? s.turn
    : FIRST_PLAYER.SOLO[s.challenge?.answers.BLUE === undefined ? 'BLUE' : 'RED'];

/** cyrb53: a small, stable 53-bit string hash (no Node APIs in the engine package). */
function cyrb53(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/**
 * Hash of the full final state of seeded Solo bot games (T-C3-06). The expected value was
 * recorded before Team mode got three qubits, so any change to Solo play shows up here.
 */
export function soloFingerprint(games: number, level: BotLevel): string {
  const parts: string[] = [];
  for (let seed = 1; seed <= games; seed++) {
    const rng = mulberry32(seed);
    let state = createGame(defaultConfig('SOLO'), rng).state;
    while (state.phase !== 'FINISHED') {
      const action = botAction(state, seatToAct(state), rng, level);
      if (!action) throw new Error(`no bot action, seed ${seed}`);
      state = applyAction(state, action, rng).state;
    }
    parts.push(cyrb53(JSON.stringify(state)));
  }
  return cyrb53(parts.join(','));
}
