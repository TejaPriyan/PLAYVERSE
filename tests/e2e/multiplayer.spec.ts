import { expect, test } from '@playwright/test';

test.describe('PLAYVERSE Real Two-Browser Multiplayer & Platform E2E', () => {
  test('Golden Vertical Slice: Two independent browsers create room, join via 6-char code, play authoritative match, view results, rematch & exit cleanly', async ({
    browser,
  }) => {
    const hostContext = await browser.newContext();
    const joinerContext = await browser.newContext();

    const hostPage = await hostContext.newPage();
    const joinerPage = await joinerContext.newPage();

    const uncaughtErrors: string[] = [];
    hostPage.on('pageerror', (err) => uncaughtErrors.push(`Host error: ${err.message}`));
    joinerPage.on('pageerror', (err) => uncaughtErrors.push(`Joiner error: ${err.message}`));

    // 1. Host navigates to Tic-Tac-Toe details and creates a Private Room
    await hostPage.goto('/games/tic-tac-toe');
    await expect(
      hostPage.getByRole('heading', { name: 'Neon Tic-Tac-Toe', exact: true })
    ).toBeVisible();
    await hostPage.getByTestId('create-private-room-btn').click();

    await expect(hostPage).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
    const roomCode = (await hostPage.getByTestId('room-code-display').textContent())?.trim() || '';
    expect(roomCode).toHaveLength(6);

    // 2. Joiner opens Home, clicks Join with Code, tests invalid/nonexistent code error first
    await joinerPage.goto('/');
    await joinerPage.getByTestId('hero-join-code-btn').click();
    await joinerPage.getByTestId('join-code-input').fill('ZZZZZZ');
    await joinerPage.getByTestId('join-code-submit').click();
    await expect(joinerPage.getByTestId('join-code-error')).toBeVisible();

    // 3. Joiner enters Host's room code in lowercase to verify normalization & joins room
    await joinerPage.getByTestId('join-code-input').fill(roomCode.toLowerCase());
    await joinerPage.getByTestId('join-code-submit').click();
    await expect(joinerPage).toHaveURL(new RegExp(`/room/${roomCode}$`));

    // 4. Both browsers see 2/2 players in the lobby
    await expect(hostPage.getByText('Lobby Players (2/2)')).toBeVisible();
    await expect(joinerPage.getByText('Lobby Players (2/2)')).toBeVisible();

    // 5. Host starts the match; both browsers transition into active Tic-Tac-Toe stage
    await hostPage.getByTestId('start-match-btn').click();
    await expect(hostPage.getByTestId('active-game-stage')).toBeVisible();
    await expect(joinerPage.getByTestId('active-game-stage')).toBeVisible();

    // 6. Alternating server-validated moves: Host (X) wins top row [0, 1, 2]
    await hostPage.getByTestId('ttt-cell-0').click();
    await expect(joinerPage.getByTestId('ttt-cell-0')).toContainText('X');

    await joinerPage.getByTestId('ttt-cell-3').click();
    await expect(hostPage.getByTestId('ttt-cell-3')).toContainText('O');

    await hostPage.getByTestId('ttt-cell-1').click();
    await expect(joinerPage.getByTestId('ttt-cell-1')).toContainText('X');

    await joinerPage.getByTestId('ttt-cell-4').click();
    await expect(hostPage.getByTestId('ttt-cell-4')).toContainText('O');

    await hostPage.getByTestId('ttt-cell-2').click();

    // 7. Both browsers transition to the server-validated Match Results Screen
    await expect(hostPage.getByTestId('match-results-panel')).toBeVisible();
    await expect(joinerPage.getByTestId('match-results-panel')).toBeVisible();
    await expect(hostPage.getByTestId('match-winner-heading')).toContainText('Wins!');

    // 8. Host triggers Rematch -> both return to a fresh match board cleanly
    await hostPage.getByTestId('rematch-btn').click();
    await expect(hostPage.getByTestId('active-game-stage')).toBeVisible();
    await expect(joinerPage.getByTestId('active-game-stage')).toBeVisible();

    // 9. Clean exit back to Game Library
    await joinerPage.getByTestId('leave-room-btn').click();
    await expect(joinerPage).toHaveURL('/games');
    await hostPage.getByTestId('leave-room-btn').click();
    await expect(hostPage).toHaveURL('/games');

    expect(uncaughtErrors).toEqual([]);
    await hostContext.close();
    await joinerContext.close();
  });

  test('Game Library Filters, 3D Neon Kart Practice vs [BOT], Leaderboards & Profile Persistence', async ({
    page,
  }) => {
    const uncaughtErrors: string[] = [];
    page.on('pageerror', (err) => uncaughtErrors.push(err.message));

    // 1. Browse & filter Game Library for 3D WebGL games
    await page.goto('/games');
    await page.getByLabel('Dimension filter').selectOption('3D');
    await expect(page.getByTestId('game-card-neon-kart-3d')).toBeVisible();

    // 2. Open 3D Neon Kart Racing & launch Practice vs [BOT]
    await page.goto('/games/neon-kart-3d');
    await page.getByTestId('solo-practice-btn').click();
    await expect(page).toHaveURL(/\/room\/[A-Z0-9]{6}$/);

    // Verify [BOT] seat is clearly labeled in the lobby
    await expect(
      page.locator('[data-testid^="lobby-player-"]').filter({ hasText: '[BOT]' })
    ).toBeVisible();

    // Start 3D Kart match and verify stage mounts & cleans up without errors
    await page.getByTestId('start-match-btn').click();
    await expect(page.getByTestId('active-game-stage')).toBeVisible();
    await expect(page.getByText('3D Quality:')).toBeVisible();

    await page.getByTestId('leave-room-btn').click();
    await expect(page).toHaveURL('/games');

    // 3. Verify Leaderboards & Profile pages render live persisted data cleanly
    await page.goto('/leaderboards');
    await expect(page.getByRole('heading', { name: 'Competitive Leaderboards' })).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByText('Recent Validated Match History')).toBeVisible();

    expect(uncaughtErrors).toEqual([]);
  });
});
