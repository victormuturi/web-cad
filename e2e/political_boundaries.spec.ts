import { test, expect } from '@playwright/test';

test('verify political boundaries in Phase 1', async ({ page }) => {
    // 1. Navigate to the app
    await page.goto('http://localhost:5176/');

    // 2. Select Phase 1 (Analyze)
    await page.click('text=Phase 1', { force: true });

    // 3. Switch to ANALYZE mode via Status Bar
    // The status bar initially shows "EDIT" (default mode)
    await page.click('text=EDIT');
    await page.click('text=ANALYZE');

    // 4. Search for Nairobi
    const searchInput = page.locator('[placeholder="Search for a location..."]');
    await searchInput.fill('Nairobi, Kenya');
    await page.waitForTimeout(3000); // Wait longer for predictions
    await page.click('text=Nairobi', { strict: false });

    // 5. Toggle Political Divisions
    const toggleButton = page.locator('button:has-text("OFF")');
    await expect(toggleButton).toBeVisible();
    await toggleButton.click();
    await expect(page.locator('button:has-text("ON")')).toBeVisible();

    // 6. Verify and Zoom
    // Since map rendering is hard to verify with Playwright exactly, 
    // we check console logs for the boundary layer update which indicates rendering logic is firing.
    const logs: string[] = [];
    page.on('console', msg => {
        const text = msg.text();
        logs.push(text);
        console.log(`[BROWSER]: ${text}`); // Print to stdout immediately
    });
    page.on('pageerror', err => {
        console.log(`[BROWSER ERROR]: ${err.message}`);
    });

    // Zoom out to trigger level changes
    await page.mouse.wheel(0, -1000);
    await page.waitForTimeout(2000);

    const boundaryLogs = logs.filter(log => log.includes('Boundary Layer - Current Zoom'));
    expect(boundaryLogs.length).toBeGreaterThan(0);

    console.log('Detected boundary logs:', boundaryLogs);
});
