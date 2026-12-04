// How long the football stays in the fog under different deck counts (docs/proposals/deck-fog-length.md).
// `pnpm --filter @qa/engine sim:fog [games] [EASY|NORMAL] [SOLO|TEAM]`. Every deck keeps 55 cards.
import {
  applyAction,
  ballPosition,
  botAction,
  createGame,
  DEFAULT_DECK_COUNTS,
  defaultConfig,
  FIRST_PLAYER,
  mulberry32,
  type BotLevel,
  type DeckCounts,
  type GameState,
  type Mode,
  type PlayerId,
} from '../src/index';

// Each entry sets all three counts, so it does not depend on DEFAULT_DECK_COUNTS.
const DECKS: Record<string, Partial<DeckCounts>> = {
  'old M3 C3 SX12': { MEASURE: 3, CNOT: 3, SX: 12 },
  'M5 C3 SX10': { MEASURE: 5, CNOT: 3, SX: 10 },
  'M3 C5 SX10': { MEASURE: 3, CNOT: 5, SX: 10 },
  'M4 C4 SX10': { MEASURE: 4, CNOT: 4, SX: 10 },
  'default M5 C5 SX8': { MEASURE: 5, CNOT: 5, SX: 8 },
  'M6 C4 SX8': { MEASURE: 6, CNOT: 4, SX: 8 },
};

const games = Number(process.argv[2] ?? 2000);
const level = (process.argv[3] ?? 'NORMAL') as BotLevel;
const mode = (process.argv[4] ?? 'TEAM') as Mode;

/** Every seat is a bot, so whichever seat still has to act goes next. */
function nextSeat(s: GameState): PlayerId {
  if (s.phase === 'PLAYING') return s.turn;
  const side = s.challenge?.answers.BLUE === undefined ? 'BLUE' : 'RED';
  return FIRST_PLAYER[s.config.mode][side];
}

const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;

console.log(`${games} ${mode} games per deck, ${level} bots, seeds 1000..${999 + games}`);
console.log(
  'deck | fog turns | avg fog spell | longest | fog entries/game | TDs/game | tie -> quiz',
);
for (const [name, change] of Object.entries(DECKS)) {
  const deckCounts: DeckCounts = { ...DEFAULT_DECK_COUNTS, ...change };
  let plays = 0;
  let fogPlays = 0;
  let spells = 0;
  let spellTurns = 0;
  let longest = 0;
  let touchdowns = 0;
  let ties = 0;
  for (let g = 0; g < games; g++) {
    // Same seeds for every deck, so the decks are compared on the same dice and shuffles where possible.
    const rng = mulberry32(1000 + g);
    let s = createGame({ ...defaultConfig(mode), deckCounts }, rng).state;
    let run = 0;
    let tied = false;
    const endSpell = (): void => {
      spellTurns += run;
      longest = Math.max(longest, run);
      run = 0;
    };
    for (let i = 0; i < 5000 && s.phase !== 'FINISHED'; i++) {
      if (s.phase === 'CHALLENGE') tied = true;
      const action = botAction(s, nextSeat(s), rng, level);
      if (!action) throw new Error(`seed ${1000 + g}: bot had no action`);
      const before = s.score.BLUE + s.score.RED;
      s = applyAction(s, action, rng).state;
      if (action.type !== 'PLAY_CARD') continue;
      plays++;
      touchdowns += s.score.BLUE + s.score.RED - before;
      if (ballPosition(s.qubits) === 'FOG') {
        fogPlays++;
        run++;
        if (run === 1) spells++;
      } else if (run > 0) endSpell();
    }
    if (run > 0) endSpell();
    if (tied) ties++;
  }
  console.log(
    [
      name,
      pct(fogPlays / plays),
      (spellTurns / Math.max(1, spells)).toFixed(1),
      longest,
      (spells / games).toFixed(2),
      (touchdowns / games).toFixed(2),
      pct(ties / games),
    ].join(' | '),
  );
}
