import { test, expect } from '@playwright/test';

test('Airport Planning End-to-End Flow', async ({ page }) => {
    // 1. Navigate to the application
    await page.goto('http://localhost:5174/');
    await page.waitForSelector('#root');
    await page.screenshot({ path: 'e2e/debug_start.png' });

    // 2. Select Phase 1
    const phase1Card = page.getByText('Phase 1');
    await phase1Card.waitFor();
    await phase1Card.click({ force: true });
    await page.screenshot({ path: 'e2e/debug_after_phase_selection.png' });

    // 3. Switch to ANALYZE mode
    // The mode dropdown initially says EDIT
    const modeDropdown = page.getByText('EDIT').first();
    await modeDropdown.waitFor();
    await modeDropdown.click();

    const analyzeOption = page.locator('.mode-item', { hasText: 'ANALYZE' });
    await analyzeOption.waitFor();
    await analyzeOption.click();

    // Wait for the UI to update to ANALYZE mode
    await expect(page.getByText('ANALYZE').first()).toBeVisible();

    // 4. Open the Building Design Panel (DESIGN toggle in status bar)
    // Check if it's already open (it might be preserved in state)
    const locationInput = page.getByPlaceholder('Search for a location...');
    if (!(await locationInput.isVisible())) {
        const designToggle = page.getByText('DESIGN').first();
        await designToggle.waitFor();
        await designToggle.click();
        await locationInput.waitFor({ timeout: 10000 });
    }

    // 5. Select Location
    await locationInput.click();
    await locationInput.fill('Nairobi');

    // Wait for predictions and trigger mousedown on the first one
    // Component uses onMouseDown for selection
    const predictionText = 'Nairobi, Kenya';
    const prediction = page.getByText(predictionText).first();
    await prediction.waitFor({ timeout: 10000 });
    await prediction.dispatchEvent('mousedown');

    // Wait a moment for state update and dropdown to close
    await page.waitForTimeout(1000);

    // 6. Select Building Type
    const typeSearch = page.getByPlaceholder('Search building types...');
    await typeSearch.waitFor();
    await typeSearch.fill('Airport');

    // Click the "Airport" list item specifically
    // We look for a div that contains exactly "Airport" and has an icon
    const airportItem = page.locator('div')
        .filter({ has: page.getByText('Airport', { exact: true }) })
        .filter({ has: page.locator('svg') })
        .last();
    await airportItem.waitFor();
    await airportItem.click({ force: true });

    // 7. Run Planning
    // Wait for the button to change text to "Plan Airport Strategy"
    const planButton = page.getByRole('button', { name: 'Plan Airport Strategy' });
    // If it doesn't appear in 10s, take a screenshot
    try {
        await planButton.waitFor({ state: 'visible', timeout: 10000 });
    } catch (e) {
        await page.screenshot({ path: 'e2e/debug_button_failed.png' });
        throw e;
    }
    await planButton.click();

    // 8. Verify Results
    // Wait for results to appear
    const resultsHeading = page.getByText('RECOMMENDED ZONES');
    await resultsHeading.waitFor({ timeout: 60000 });

    await expect(resultsHeading).toBeVisible();

    // Check if at least one zone and score are visible
    await expect(page.getByText('/100').first()).toBeVisible();
});
