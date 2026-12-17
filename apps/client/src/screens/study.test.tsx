import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { ServerMessage } from '@qa/protocol';

const send = vi.fn();
vi.mock('../net/connection', () => ({ connection: vi.fn(), send: (m: unknown) => send(m) }));

const { useGame } = await import('../state/store');
const { StudyScreen } = await import('./study');

type Study = Extract<ServerMessage, { type: 'STUDY_STATE' }>;
const state = (s: Partial<Study>): Study => ({
  type: 'STUDY_STATE',
  code: 'P07',
  stage: 'CONSENT',
  gameMode: null,
  questions: [],
  result: null,
  ...s,
});
const receive = (m: ServerMessage) => act(() => useGame.getState().receive(m));
const show = (url = '/study') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <StudyScreen />
    </MemoryRouter>,
  );

beforeEach(() => {
  send.mockClear();
  sessionStorage.clear();
  localStorage.clear();
  useGame.setState({ study: null });
});

describe('Study screen (ui-spec §18, P-7.3)', () => {
  it('opens the study from ?code= in capitals', () => {
    show('/study?code=p07');
    expect(send).toHaveBeenCalledWith({ type: 'STUDY_START', code: 'P07' });
  });

  it('without a code it asks for one and checks it first', () => {
    show();
    fireEvent.change(screen.getByTestId('study-code'), { target: { value: 'a b' } });
    fireEvent.click(screen.getByTestId('study-code-submit'));
    expect(send).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('study-code'), { target: { value: 'p12' } });
    fireEvent.click(screen.getByTestId('study-code-submit'));
    expect(send).toHaveBeenCalledWith({ type: 'STUDY_START', code: 'P12' });
  });

  it('consent needs the box ticked and sends only the background given', () => {
    receive(state({}));
    show();
    const start = screen.getByTestId('study-start') as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('study-experience-HEARD'));
    fireEvent.click(screen.getByTestId('study-consent-agree'));
    fireEvent.click(start);
    expect(send).toHaveBeenCalledWith({
      type: 'STUDY_CONSENT',
      background: { experience: 'HEARD' },
    });
  });

  it('asks one question at a time and sends the whole sheet with the choice as shown', () => {
    receive(
      state({
        stage: 'PRE',
        questions: [
          { id: 'Q3', prompt: 'S on |+⟩?', choices: ['|0⟩', '|i⟩'] },
          { id: 'Q1', prompt: 'H on |0⟩?', choices: ['|+⟩', '|1⟩'] },
        ],
      }),
    );
    show();
    expect(screen.getByTestId('study-progress').textContent).toBe('Question 1 of 2');
    const next = screen.getByTestId('study-next') as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('study-choice-1'));
    fireEvent.click(next);
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByTestId('study-question').dataset.question).toBe('Q1');
    fireEvent.click(screen.getByTestId('study-choice-0'));
    fireEvent.click(screen.getByTestId('study-next'));
    const sheet = send.mock.calls[0]![0] as {
      type: string;
      test: string;
      answers: { questionId: string; choice: number; ms: number }[];
    };
    expect(sheet).toMatchObject({ type: 'STUDY_ANSWERS', test: 'PRE' });
    expect(sheet.answers.map((a) => [a.questionId, a.choice])).toEqual([
      ['Q3', 1],
      ['Q1', 0],
    ]);
    for (const a of sheet.answers) expect(a.ms).toBeGreaterThanOrEqual(0);
  });

  it.each([
    ['SOLO', 8],
    ['TEAM', 10],
  ] as const)('the survey after a %s game has %i items', (mode, items) => {
    receive(state({ stage: 'SURVEY', gameMode: mode }));
    show();
    expect(screen.queryByTestId(`study-likert-${items}-1`)).not.toBeNull();
    expect(screen.queryByTestId(`study-likert-${items + 1}-1`)).toBeNull();
    const submit = screen.getByTestId('study-survey-submit') as HTMLButtonElement;
    for (let i = 1; i < items; i++) fireEvent.click(screen.getByTestId(`study-likert-${i}-4`));
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByTestId(`study-likert-${items}-5`));
    fireEvent.change(screen.getByTestId('study-open-helped'), { target: { value: 'preview' } });
    fireEvent.click(submit);
    expect(send).toHaveBeenCalledWith({
      type: 'STUDY_SURVEY',
      likert: [...Array<number>(items - 1).fill(4), 5],
      open: { confusing: '', helped: 'preview', comments: '' },
    });
  });

  it('done shows both scores and the answers', () => {
    receive(
      state({
        stage: 'DONE',
        gameMode: 'SOLO',
        result: {
          pre: 4,
          post: 9,
          total: 10,
          review: [
            {
              id: 'Q1',
              prompt: 'H on |0⟩?',
              correct: '|+⟩',
              pre: '|1⟩',
              post: '|+⟩',
              preCorrect: false,
              postCorrect: true,
            },
          ],
        },
      }),
    );
    show();
    expect(screen.getByTestId('study-score-pre').textContent).toBe('4 / 10');
    expect(screen.getByTestId('study-score-post').textContent).toBe('9 / 10');
    expect(screen.getByTestId('study-review').textContent).toContain('H on |0⟩?');
  });

  it('remembers the code for this tab, so a new server session reopens the study', () => {
    receive(state({ code: 'P09' }));
    expect(sessionStorage.getItem('qa.study')).toBe('P09');
  });
});
