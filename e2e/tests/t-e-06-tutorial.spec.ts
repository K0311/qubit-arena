import { expect, test } from './helpers';

/**
 * T-E-06 — Tutorial lesson 1 can be completed (test-plan §3.7, ui-spec §11): the learner follows
 * the coach, plays only the highlighted card each step, and the lesson is marked done.
 */
test('T-E-06 Tutorial: lesson 1 can be completed', async ({ newPlayer }) => {
  const page = await newPlayer();
  await page.goto('/');
  await page.getByTestId('menu-tutorial').click();
  await expect(page).toHaveURL(/\/tutorial\/1$/);
  await expect(page.getByTestId('game-screen')).toBeVisible();
  await expect(page.getByTestId('lesson-item-2')).toBeDisabled();

  await page.getByTestId('tutorial-start').click();
  for (const [i, gate] of (['X', 'H', 'S'] as const).entries()) {
    await expect(page.getByTestId('tutorial-card')).toBeVisible();
    // Only the card the coach asks for can be played.
    const coached = page.locator('.game-hand .is-coached');
    await expect(coached).toHaveAttribute('data-gate', gate);
    await expect(page.locator('.game-hand button[data-gate]:disabled').first()).toBeVisible();
    await coached.click();
    await page.getByTestId('play-card').click();
    await expect(page.getByTestId(`tutorial-goal-${i}`)).toHaveAttribute('data-done', 'true', {
      timeout: 15_000,
    });
  }

  await expect(page.getByTestId('tutorial-complete')).toBeVisible();
  await expect(page.getByTestId('lesson-item-1')).toContainText('✓');
  await expect(page.getByTestId('lesson-item-2')).toBeEnabled();
  const done = await page.evaluate(() => localStorage.getItem('qa.tutorial.done'));
  expect(JSON.parse(done ?? '[]')).toContain(1);

  await page.getByTestId('tutorial-next').click();
  await expect(page).toHaveURL(/\/tutorial\/2$/);
  await expect(page.getByTestId('tutorial-start')).toBeVisible();
});
