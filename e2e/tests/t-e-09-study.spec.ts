import type { Page } from '@playwright/test';
import { answerChallengeToEnd, expect, isOver, moverOf, playCard, test } from './helpers';

/** Answers every question of the open test with the first choice shown. */
async function takeQuiz(page: Page) {
  for (let i = 1; i <= 10; i++) {
    await expect(page.getByTestId('study-progress')).toHaveText(`Question ${i} of 10`);
    await page.getByTestId('study-choice-0').click();
    await page.getByTestId('study-next').click();
  }
}

/**
 * T-E-09 — Study (P-7.3, ui-spec §18): one participant goes through the whole study with a
 * code and sees both scores and the answers at the end.
 */
test('T-E-09 Study: consent, pre-test, tutorial, a game, post-test, survey, results', async ({
  newPlayer,
}) => {
  test.setTimeout(180_000);
  const page = await newPlayer();
  // The e2e server lives for the whole run, so each run needs its own participant code.
  const code = `E2E-${Date.now().toString(36).slice(-6).toUpperCase()}`;
  await page.goto(`/study?code=${code.toLowerCase()}`);

  await expect(page.getByTestId('study-start')).toBeDisabled();
  await page.getByTestId('study-experience-NONE').click();
  await page.getByTestId('study-consent-agree').check();
  await page.getByTestId('study-start').click();

  await takeQuiz(page);

  // The tutorial itself is T-E-06; here the participant says they finished it.
  await expect(page.getByTestId('study-tutorial-lesson-5')).toBeVisible();
  await page.getByTestId('study-tutorial-done').click();

  await page.getByTestId('study-game-SOLO').click();
  await expect(page).toHaveURL(/\/game\//);
  for (let turn = 0; turn < 60 && !(await isOver([page])); turn++) {
    const mover = await moverOf([page], 15_000);
    if (!mover) break;
    await playCard(mover, 0);
  }
  await answerChallengeToEnd([page]);
  await expect(page.getByTestId('result-winner')).toBeVisible();
  await page.getByTestId('study-continue').click();
  await expect(page).toHaveURL(/\/study$/);

  await takeQuiz(page);

  // Solo: survey items 1–8 only.
  await expect(page.getByTestId('study-likert-9-1')).toHaveCount(0);
  for (let i = 1; i <= 8; i++) await page.getByTestId(`study-likert-${i}-4`).click();
  await page.getByTestId('study-open-helped').fill('the move preview');
  await page.getByTestId('study-survey-submit').click();

  await expect(page.getByTestId('study-score-pre')).toHaveText(/^\d+ \/ 10$/);
  await expect(page.getByTestId('study-score-post')).toHaveText(/^\d+ \/ 10$/);
  await expect(page.getByTestId('study-review').locator('tbody tr')).toHaveCount(10);
});
