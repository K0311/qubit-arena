import type { BallPosition, CardKind, GameEvent } from '@qa/engine';

/**
 * Coach copy for the five lessons (rules.md §11, ui-spec §11). The cards and the starting square
 * come from the engine (TUTORIAL_LESSONS); `to` is only what the text promises, and a unit test
 * checks it against the gate matrices so the copy can never drift from the physics.
 */
export type CoachStep = {
  readonly card: CardKind;
  /** Where the copy says the ball lands; omitted for a 50/50 measurement. */
  readonly to?: BallPosition;
  readonly text: string;
  readonly goal: string;
};

export type LessonCopy = {
  readonly id: number;
  readonly title: string;
  readonly intro: string;
  readonly steps: readonly CoachStep[];
  readonly outro: string;
  /** ui-spec §11: the state panel appears from lesson 2 on. */
  readonly statePanel: boolean;
};

export const LESSONS: readonly LessonCopy[] = [
  {
    id: 1,
    title: 'The board and the six states',
    intro:
      'The football is a qubit. It can rest on six squares: the six basic qubit states. |0⟩ and |1⟩ are the usual bit values; the other four are superpositions. You are Blue, and your end zone is |+⟩. Red’s end zone is |−⟩.',
    steps: [
      {
        card: 'X',
        to: 'ONE',
        text: 'Play the glowing X card. X swaps |0⟩ and |1⟩: follow the bright line on the board.',
        goal: 'Move the ball to |1⟩ with X',
      },
      {
        card: 'H',
        to: 'MINUS',
        text: 'Now play H. From |1⟩, H sends the ball to |−⟩, Red’s end zone. Nobody scores there: Red did not move it in.',
        goal: 'Move the ball to |−⟩ with H',
      },
      {
        card: 'S',
        to: 'MINUS_I',
        text: 'Play S. S turns the ball a quarter of the way around the middle ring.',
        goal: 'Move the ball to |−i⟩ with S',
      },
    ],
    outro:
      'Every card is a quantum gate, and every line on the board is one gate’s move. In the tutorial the bot only plays I, so the ball waits for you.',
    statePanel: false,
  },
  {
    id: 2,
    title: 'Basic gates',
    intro:
      'Seven gates move the ball on the board. You will play each one once: X, Z, H, then S, √X, Y and I. Select a card to see its line light up before you play.',
    steps: [
      {
        card: 'X',
        to: 'ONE',
        text: 'X is the quantum NOT: it swaps |0⟩ and |1⟩.',
        goal: 'X: |0⟩ → |1⟩',
      },
      {
        card: 'Z',
        to: 'ONE',
        text: 'Z flips the sign of |1⟩. You cannot see a sign on |0⟩ or |1⟩, so the ball stays; Z swaps |+⟩ and |−⟩ instead.',
        goal: 'Z: the ball stays at |1⟩',
      },
      {
        card: 'H',
        to: 'MINUS',
        text: 'H makes superpositions: |0⟩ ↔ |+⟩ and |1⟩ ↔ |−⟩.',
        goal: 'H: |1⟩ → |−⟩',
      },
      {
        card: 'S',
        to: 'MINUS_I',
        text: 'S is a quarter turn around the z axis: |+⟩ → |i⟩ → |−⟩ → |−i⟩ → |+⟩.',
        goal: 'S: |−⟩ → |−i⟩',
      },
      {
        card: 'SX',
        to: 'ONE',
        text: '√X is half of X: two √X make one X. From |−i⟩ it reaches |1⟩.',
        goal: '√X: |−i⟩ → |1⟩',
      },
      {
        card: 'Y',
        to: 'ZERO',
        text: 'Y swaps |0⟩ and |1⟩ like X, and also swaps |+⟩ and |−⟩ like Z.',
        goal: 'Y: |1⟩ → |0⟩',
      },
      {
        card: 'I',
        to: 'ZERO',
        text: 'I does nothing. It still uses your turn: sometimes waiting is the best move.',
        goal: 'I: the ball stays at |0⟩',
      },
    ],
    outro:
      'The ? button opens the Gate Reference with every move. The state panel on the right shows the same change as a Bloch vector and as probabilities.',
    statePanel: true,
  },
  {
    id: 3,
    title: 'Measurement',
    intro:
      'Measure looks at the ball in the |0⟩ / |1⟩ basis. What happens depends on where the ball is.',
    steps: [
      {
        card: 'MEASURE',
        to: 'ZERO',
        text: 'Play Measure on |0⟩. The answer is already certain, so the ball does not move: a failed punt.',
        goal: 'Measure at |0⟩: failed punt',
      },
      {
        card: 'SX',
        to: 'MINUS_I',
        text: 'Play √X to put the ball into the superposition |−i⟩.',
        goal: 'Move the ball to |−i⟩ with √X',
      },
      {
        card: 'MEASURE',
        text: 'Measure again. From a superposition the ball lands on |0⟩ or |1⟩, 50 % each. The server draws the result fairly.',
        goal: 'Measure the superposition (50 / 50)',
      },
    ],
    outro:
      'Measurement turns a superposition into |0⟩ or |1⟩. You can know the chances, but not the result.',
    statePanel: true,
  },
  {
    id: 4,
    title: 'Touchdowns',
    intro:
      'You score by moving the ball into your own end zone (|+⟩ for Blue) on your own turn. This lesson starts at |1⟩.',
    steps: [
      {
        card: 'H',
        to: 'MINUS',
        text: 'Play H to push the ball into |−⟩. That is Red’s end zone, but Red did not move it there, so nobody scores.',
        goal: 'Push the ball into Red’s end zone (no score)',
      },
      {
        card: 'Z',
        to: 'PLUS',
        text: 'Z swaps |−⟩ and |+⟩. Play it to move the ball into your end zone on your turn: touchdown!',
        goal: 'Move the ball into |+⟩ with Z: touchdown',
      },
    ],
    outro:
      'After a touchdown the ball kicks off again from |0⟩ or |1⟩. The first side to 7 points wins.',
    statePanel: true,
  },
  {
    id: 5,
    title: 'CNOT and the fog',
    intro:
      'CNOT links the ball to a second qubit, the partner, which starts at |+⟩. Watch the partner sphere in the state panel.',
    steps: [
      {
        card: 'CNOT',
        to: 'FOG',
        text: 'Play CNOT. The ball and the partner are now entangled: the ball has no single square, so it hides in the fog.',
        goal: 'Enter the fog with CNOT',
      },
      {
        card: 'CNOT',
        to: 'ZERO',
        text: 'CNOT undoes itself. Play a second CNOT right away and the ball comes back to |0⟩.',
        goal: 'Leave the fog with a second CNOT',
      },
      {
        card: 'CNOT',
        to: 'FOG',
        text: 'Back into the fog. Remember: the ball cannot score while it is in the fog.',
        goal: 'Enter the fog again',
      },
      {
        card: 'MEASURE',
        text: 'Measure the ball. It leaves the fog at |0⟩ or |1⟩ (50 / 50), and the partner collapses to match.',
        goal: 'Leave the fog with Measure',
      },
    ],
    outro:
      'That is entanglement: two qubits that only make sense together. You have finished the tutorial. Try a game against the bot!',
    statePanel: true,
  },
];

export const lessonCopy = (id: number): LessonCopy | undefined => LESSONS.find((l) => l.id === id);

/** How many coach steps are done: the learner's (P1) own cards in the game log. */
export function lessonStep(log: readonly GameEvent[]): number {
  return log.filter((e) => e.type === 'CARD_PLAYED' && e.player === 'P1').length;
}

const DONE_KEY = 'qa.tutorial.done';

/** Finished lessons, kept in localStorage (P-5.3). Empty when storage is blocked. */
export function loadDone(): number[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((n): n is number => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

export function markDone(id: number): void {
  const done = loadDone();
  if (done.includes(id)) return;
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify([...done, id].sort((a, b) => a - b)));
  } catch {
    // Not saved; the lesson list just shows it as not done after a reload.
  }
}

/** Lesson 1 is always open; each next lesson opens when the one before it is done. */
export const isUnlocked = (id: number, done: readonly number[]): boolean =>
  id === 1 || done.includes(id - 1);
