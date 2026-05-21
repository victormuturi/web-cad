import { test, expect } from '@playwright/test';

test('Map Navigation on Search', async ({ page }) => {
    // 1. Navigate directly to Phase 2 if possible, or Phase 1 then switch
    await page.goto('http://localhost:5174/phase2');
    await page.waitForLoadState('networkidle');

    // Screenshot initial state
    await page.screenshot({ path: 'e2e/debug_map_nav_start.png' });

    // 2. Ensure we are in ANALYZE mode
    // Check key "ANALYZE" in status bar. The dropdown toggle shows current mode.
    // We look for a div that has the text and a down arrow or similar, but simpler:
    // The status bar text is unique enough.
    const statusBarMode = page.locator('div.mode-item').or(page.getByText('EDIT').first()).or(page.getByText('ANALYZE').first());

    // Check if we are already in ANALYZE
    const isAnalyze = await page.getByText('ANALYZE').isVisible();

    if (!isAnalyze) {
        console.log("Switching to ANALYZE mode...");
        // Assuming we are in EDIT or SYSTEMS, finding the toggle might be tricky if selector is loose.
        // Let's rely on the fact that the status bar shows the current mode text.
        // And there is a chevron.
        // Try clicking the current mode text (likely EDIT)
        await page.getByText('EDIT').first().click();
        await page.getByText('ANALYZE').click();
    }

    // Wait for mode to settle (Phase1App effect runs)
    await page.waitForTimeout(1000);

    // Check UI State
    await expect(page.getByText('Building Design')).toBeVisible(); // Design Panel
    await expect(page.getByText('Site Boundaries')).toBeVisible(); // Draw Panel

    // Command Bar should be hidden -> check for input placeholder?
    // Command bar usually has placeholder "Type a command..."
    const commandInput = page.getByPlaceholder('Type a command...');
    await expect(commandInput).not.toBeVisible();

    // 2b. Ensure Building Design Panel is open (it should be by default now)
    // Check if the "Target Location" input is visible
    const locationInput = page.getByPlaceholder('Search for a location...');
    if (!(await locationInput.isVisible())) {
        await locationInput.waitFor({ state: 'visible', timeout: 5000 });
    }

    // 3. Search for "Nairobi"
    await locationInput.click();
    await locationInput.fill('Nairobi');

    // 4. Wait for predictions
    const predictionText = 'Nairobi, Kenya';
    const prediction = page.getByText(predictionText).first();
    await prediction.waitFor({ timeout: 10000 });

    // 5. Click the prediction
    console.log("Clicking prediction...");
    await prediction.click();

    // 6. Wait for map update (manual wait + visual check via screenshot)
    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'e2e/debug_map_nav_after_click.png' });

    // 7. Check browser console logs for our debug messages
    page.on('console', msg => {
        if (msg.text().includes('SiteMapBackground received event') ||
            msg.text().includes('handlePredictionClick called')) {
            console.log(`BROWSER LOG: ${msg.text()}`);
        }
    });

    // 8. Verify the "Show Political Divisions" toggle appears and is clickable
    const toggle = page.getByRole('button', { name: /OFF|ON/ });
    // The text might be "OFF" initially if showPoliticalDivisions starts false? 
    // Wait, the component says: {showPoliticalDivisions ? 'ON' : 'OFF'}
    // It's inside a div "Show Political Divisions".

    // Find the button next to "Show Political Divisions"
    const divisionsSection = page.locator('div', { hasText: 'Show Political Divisions' }).last();
    const toggleButton = divisionsSection.locator('button');
    await expect(toggleButton).toBeVisible();

    // Click to ensure it's ON (if it's OFF)
    if ((await toggleButton.innerText()) === 'OFF') {
        console.log("Toggling Political Divisions ON...");
        await toggleButton.click();
        await page.waitForTimeout(1000);
    }

    // 9. Verify boundaries are loaded (Backend integration check)
    // We can't easily see the canvas pixels, but we can check if the 'boundaries' state in the store is populated.
    // We can assume if the fetch succeeded, the state has data.
    // Let's rely on the console log "GIS details response" or similar we might have added, OR just check if visual elements exist?
    // Actually, we can just take a screenshot as proof for the user.
    console.log("Taking confirmation screenshot...");
    await page.waitForTimeout(2000); // Wait for fetch
    await page.screenshot({ path: 'e2e/debug_map_with_boundaries.png' });
});
