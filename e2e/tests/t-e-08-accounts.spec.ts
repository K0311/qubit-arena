import type { Page } from '@playwright/test';
import {
  answerChallengeToEnd,
  isOver,
  moverOf,
  playCard,
  startGame,
  expect,
  test,
} from './helpers';

/** Names must be unique per server run; the e2e server keeps accounts in memory. */
const suffix = Date.now().toString(36).slice(-5);

async function signUp(page: Page, name: string) {
  await page.goto('/');
  await page.getByTestId('menu-sign-in').click();
  await page.getByTestId('account-tab-register').click();
  await page.getByTestId('account-name').fill(name);
  // A throwaway password for an in-memory account on the local e2e server.
  await page.getByTestId('account-password').fill(`e2e-pw-${suffix}`);
  await page.getByTestId('account-submit').click();
  await expect(page.getByTestId('account-signout')).toBeVisible();
}

/**
 * T-E-08 — Accounts and ranking (P-6.1): two players create accounts, play a whole Solo game,
 * see their rating change on the result screen, and appear on the leaderboard. A reload keeps
 * the sign-in.
 */
test('T-E-08 accounts: a rated Solo game changes both ratings and fills the leaderboard', async ({
  newPlayer,
}) => {
  const names = [`Ann ${suffix}`, `Bob ${suffix}`];
  const players = [await newPlayer(), await newPlayer()];
  for (const [i, p] of players.entries()) await signUp(p, names[i]!);

  const pages = await startGame(async () => players.shift()!, 'solo', 'T-E-08');
  for (let turn = 0; turn < 40 && !(await isOver(pages)); turn++) {
    const mover = await moverOf(pages);
    if (!mover) break;
    await playCard(mover, 0);
  }
  await answerChallengeToEnd(pages);

  for (const p of pages) {
    await expect(p.getByTestId('result-rating')).toContainText(/Rating 1000 → \d+/);
  }

  const [first] = pages;
  await first!.reload();
  await first!.goto('/leaderboard');
  await expect(first!.getByTestId(/^leaderboard-row-/)).toHaveCount(2);
  const rows = await first!.getByTestId(/^leaderboard-row-/).allTextContents();
  expect(rows.join(' ')).toContain(names[0]!);
  expect(rows.join(' ')).toContain(names[1]!);
  // Still signed in after the reload: one of the rows is marked as yours.
  await expect(first!.locator('tr.is-you')).toHaveCount(1);
});
