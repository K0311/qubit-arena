import type { BallPosition, Position, SingleGate } from '@qa/engine';

/**
 * What a question claims about the game, so a test can check its answer against the engine
 * (CLAUDE.md rule 5: results come from the matrices, never from a table typed by hand). Each
 * entry lists, per choice, what that choice says happens; the answer must be the one choice
 * the engine agrees with.
 */
export type QuestionCheck =
  | {
      readonly kind: 'GATE';
      readonly gate: SingleGate;
      readonly from: Position;
      readonly outcomes: readonly (BallPosition | null)[];
    }
  | {
      /** 'RANDOM' = "50 % |0⟩, 50 % |1⟩". */
      readonly kind: 'MEASURE';
      readonly from: Position;
      readonly outcomes: readonly (Position | 'RANDOM' | null)[];
    }
  | {
      /** Which card takes the ball from `from` into `endZone` in one move. */
      readonly kind: 'SCORE';
      readonly from: Position;
      readonly endZone: Position;
      readonly outcomes: readonly (SingleGate | 'MEASURE')[];
    }
  | {
      /** CNOT with the partner at `partner`; an outcome is where the ball ends up. */
      readonly kind: 'CNOT';
      readonly partner: Position;
      readonly ball: Position;
      readonly outcomes: readonly (BallPosition | null)[];
    };

export type StudyQuestion = {
  readonly id: string;
  readonly prompt: string;
  readonly choices: readonly string[];
  /** Index into `choices`. Server only: sent to the participant only after the post-test. */
  readonly answer: number;
  readonly check: QuestionCheck;
};

/**
 * The learning check of user-study.md §3: one set of 10, asked before and after playing.
 * Q1–Q5 were Set A and Q6–Q10 Set B. It lives in the server, so it never ships to a browser.
 */
export const STUDY_QUESTIONS: readonly StudyQuestion[] = [
  {
    id: 'Q1',
    prompt: 'The ball is at |0⟩. You play H. Where does it go?',
    choices: ['|1⟩', '|+⟩', '|−⟩', 'It stays at |0⟩'],
    answer: 1,
    check: { kind: 'GATE', gate: 'H', from: 'ZERO', outcomes: ['ONE', 'PLUS', 'MINUS', 'ZERO'] },
  },
  {
    id: 'Q2',
    prompt: 'The ball is at |+⟩. You play Measure. What happens?',
    choices: ['It always goes to |0⟩', 'It stays at |+⟩', '50 % |0⟩, 50 % |1⟩', 'It goes to |−⟩'],
    answer: 2,
    check: { kind: 'MEASURE', from: 'PLUS', outcomes: ['ZERO', 'PLUS', 'RANDOM', 'MINUS'] },
  },
  {
    id: 'Q3',
    prompt: 'The ball is at |+⟩. You play S. Where does it go?',
    choices: ['|i⟩', '|−i⟩', '|−⟩', '|0⟩'],
    answer: 0,
    check: {
      kind: 'GATE',
      gate: 'S',
      from: 'PLUS',
      outcomes: ['PLUS_I', 'MINUS_I', 'MINUS', 'ZERO'],
    },
  },
  {
    id: 'Q4',
    prompt: 'You are Blue (end zone |+⟩). The ball is at |0⟩. Which card scores in one move?',
    choices: ['X', 'Z', 'H', 'Measure'],
    answer: 2,
    check: { kind: 'SCORE', from: 'ZERO', endZone: 'PLUS', outcomes: ['X', 'Z', 'H', 'MEASURE'] },
  },
  {
    id: 'Q5',
    prompt: 'The partner qubit is at |+⟩ and the ball is at |0⟩. You play CNOT. What happens?',
    choices: [
      'Nothing',
      'The ball goes to |1⟩',
      'The ball becomes entangled and enters the fog',
      'The ball scores',
    ],
    answer: 2,
    check: { kind: 'CNOT', partner: 'PLUS', ball: 'ZERO', outcomes: ['ZERO', 'ONE', 'FOG', null] },
  },
  {
    id: 'Q6',
    prompt: 'The ball is at |1⟩. You play H. Where does it go?',
    choices: ['|0⟩', '|+⟩', '|−⟩', 'It stays at |1⟩'],
    answer: 2,
    check: { kind: 'GATE', gate: 'H', from: 'ONE', outcomes: ['ZERO', 'PLUS', 'MINUS', 'ONE'] },
  },
  {
    id: 'Q7',
    prompt: 'The ball is at |i⟩. You play Measure. What happens?',
    choices: ['50 % |0⟩, 50 % |1⟩', 'It stays at |i⟩', 'It always goes to |1⟩', 'It goes to |−i⟩'],
    answer: 0,
    check: { kind: 'MEASURE', from: 'PLUS_I', outcomes: ['RANDOM', 'PLUS_I', 'ONE', 'MINUS_I'] },
  },
  {
    id: 'Q8',
    prompt: 'The ball is at |i⟩. You play S. Where does it go?',
    choices: ['|+⟩', '|−i⟩', '|−⟩', '|0⟩'],
    answer: 2,
    check: {
      kind: 'GATE',
      gate: 'S',
      from: 'PLUS_I',
      outcomes: ['PLUS', 'MINUS_I', 'MINUS', 'ZERO'],
    },
  },
  {
    id: 'Q9',
    prompt: 'You are Red (end zone |−⟩). The ball is at |1⟩. Which card scores in one move?',
    choices: ['H', 'X', 'Z', 'S'],
    answer: 0,
    check: { kind: 'SCORE', from: 'ONE', endZone: 'MINUS', outcomes: ['H', 'X', 'Z', 'S'] },
  },
  {
    id: 'Q10',
    prompt: 'The partner qubit is at |+⟩ and the ball is at |+⟩. You play CNOT. What happens?',
    choices: [
      'Nothing changes',
      'The ball enters the fog',
      'The ball goes to |−⟩',
      'The ball goes to |0⟩',
    ],
    answer: 0,
    check: {
      kind: 'CNOT',
      partner: 'PLUS',
      ball: 'PLUS',
      outcomes: ['PLUS', 'FOG', 'MINUS', 'ZERO'],
    },
  },
];
