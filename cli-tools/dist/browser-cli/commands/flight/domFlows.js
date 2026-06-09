import { click, fill, getUrl, isVisible, pressKey, runBrowserAction, scrollDown, snapshot, syntheticClick, waitMs } from './browserActions.js';
import { findRefByGenericText, findRefFromSnapshot, pickCityResultRef, pickSnapshotTextboxRef } from './snapshotRefs.js';
import { pickJdDateRef } from './snapshotRefs.js';
import { INPUT_ACTION, PLATFORM_DOM, RETRIES, SCROLL_AMOUNT, SNAPSHOT_PRESET, WAIT_MS } from './siteConfig.js';
export async function snapshotJdCityPanel(maxAttempts = RETRIES.jdCityPanelSnapshot) {
    let lastSnapshot = '';
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        const snap = await snapshot(SNAPSHOT_PRESET.jdCityPanel);
        lastSnapshot = snap;
        if (pickSnapshotTextboxRef(snap) || snap.includes(PLATFORM_DOM.jd.citySearchPlaceholder)) {
            return snap;
        }
        await waitMs(WAIT_MS.jdCityPanelPoll);
    }
    return lastSnapshot;
}
function hasJdCitySearchInput(snapshotText) {
    return Boolean(pickSnapshotTextboxRef(snapshotText) || snapshotText.includes(PLATFORM_DOM.jd.citySearchPlaceholder));
}
export async function openJdCityPanel(triggerRef, label) {
    const attempts = [
        () => click(triggerRef),
        () => syntheticClick(triggerRef, INPUT_ACTION.touchPointer)
    ];
    let lastSnapshot = '';
    let lastError = '';
    for (const attempt of attempts) {
        try {
            await attempt();
            await waitMs(WAIT_MS.afterJdCityPanelClick);
            lastSnapshot = await snapshot(SNAPSHOT_PRESET.jdCityPanelCompact);
            if (hasJdCitySearchInput(lastSnapshot))
                return;
        }
        catch (error) {
            lastError = error instanceof Error ? error.message : String(error);
        }
    }
    throw new Error(`JD ${label} city panel did not open${lastError ? `: ${lastError}` : ''}`);
}
export async function selectJdCity(cityName) {
    let panelSnapshot = await snapshotJdCityPanel();
    const inputRef = pickSnapshotTextboxRef(panelSnapshot);
    if (!inputRef) {
        throw new Error(`JD city search input not found for ${cityName}`);
    }
    await click(inputRef);
    await waitMs(WAIT_MS.afterShortInputFocus);
    await fill(PLATFORM_DOM.jd.citySearchSelector, cityName);
    await waitMs(WAIT_MS.afterJdCityInput);
    panelSnapshot = await snapshotJdCityPanel(RETRIES.jdCityResultRetry);
    let cityRef = pickCityResultRef(panelSnapshot, cityName);
    if (!cityRef) {
        await pressKey(INPUT_ACTION.enterKey);
        await waitMs(WAIT_MS.afterJdCityInput);
        panelSnapshot = await snapshotJdCityPanel(RETRIES.jdCityResultFallback);
        cityRef = pickCityResultRef(panelSnapshot, cityName);
    }
    if (cityRef) {
        await click(cityRef);
        await waitMs(WAIT_MS.afterJdCitySelected);
    }
    else {
        await pressKey(INPUT_ACTION.enterKey);
        await waitMs(WAIT_MS.afterJdCitySelected);
    }
    const currentUrl = await getUrl().catch(() => '');
    if (currentUrl.includes(PLATFORM_DOM.jd.cityPathFragment)) {
        panelSnapshot = await snapshotJdCityPanel(RETRIES.jdCityResultFallback);
        const retryRef = pickCityResultRef(panelSnapshot, cityName);
        if (retryRef) {
            await click(retryRef);
            await waitMs(WAIT_MS.afterJdCitySelected);
        }
    }
}
export async function selectJdDateFromResultPage(date) {
    const initialSnapshot = await snapshot(SNAPSHOT_PRESET.jdInitialDatePicker);
    const moreDateRef = findRefByGenericText(initialSnapshot, (text) => PLATFORM_DOM.jd.datePickerTriggerTexts.some((item) => text.includes(item))) ||
        findRefFromSnapshot(initialSnapshot, (line) => PLATFORM_DOM.jd.datePickerTriggerTexts.some((item) => line.includes(item)));
    if (!moreDateRef) {
        throw new Error(`JD date picker trigger not found for ${date}`);
    }
    await syntheticClick(moreDateRef, INPUT_ACTION.touchPointer);
    await waitMs(WAIT_MS.afterJdCalendarOpen);
    let lastCalendarSnapshot = '';
    for (let round = 0; round < RETRIES.jdCalendarScroll; round += 1) {
        lastCalendarSnapshot = await snapshot(SNAPSHOT_PRESET.jdCalendar);
        const dateRef = pickJdDateRef(date, lastCalendarSnapshot);
        if (dateRef) {
            await syntheticClick(dateRef, INPUT_ACTION.touchPointer);
            await waitMs(WAIT_MS.afterJdDateSelected);
            return;
        }
        await scrollDown(SCROLL_AMOUNT.jdCalendar);
        await waitMs(WAIT_MS.afterJdCalendarScroll);
    }
    throw new Error(`JD date option not found for ${date}`);
}
export async function dismissFliggyNotifyPopup() {
    const isPopupVisible = async () => {
        for (const selector of PLATFORM_DOM.fliggy.notifyVisibleSelectors) {
            const visible = await isVisible(selector).catch(() => false);
            if (visible)
                return true;
        }
        return false;
    };
    // Fliggy popup may appear asynchronously after list render; poll & close for a short window.
    for (let round = 0; round < RETRIES.fliggyPopupDismissPoll; round += 1) {
        const popupVisible = await isPopupVisible();
        if (!popupVisible) {
            await waitMs(round < RETRIES.fliggyPopupFastPollRounds ? WAIT_MS.fliggyPopupPollFast : WAIT_MS.fliggyPopupPollSlow);
            continue;
        }
        for (const selector of PLATFORM_DOM.fliggy.notifyCloseSelectors) {
            const clickable = await isVisible(selector).catch(() => false);
            if (!clickable)
                continue;
            try {
                await click(selector);
                await waitMs(WAIT_MS.afterFliggyPopupSelectorClick);
            }
            catch {
                // Ignore and continue with fallback selectors.
            }
        }
        try {
            const snap = await snapshot(SNAPSHOT_PRESET.fliggyPopup);
            const closeRef = findRefFromSnapshot(snap, (line) => PLATFORM_DOM.fliggy.notifyConfirmTexts.some((text) => line.includes(`"${text}"`))) ||
                findRefByGenericText(snap, (text) => PLATFORM_DOM.fliggy.notifyConfirmTexts.some((confirmText) => text.includes(confirmText)));
            if (closeRef) {
                await click(closeRef);
                await waitMs(WAIT_MS.afterFliggyPopupSelectorClick);
            }
        }
        catch {
            // Ignore and continue with keyboard fallback.
        }
        try {
            await runBrowserAction('press', { key: INPUT_ACTION.escapeKey });
            await waitMs(WAIT_MS.afterFliggyPopupEscape);
        }
        catch {
            // Ignore final fallback failures.
        }
    }
    return !(await isPopupVisible());
}
//# sourceMappingURL=domFlows.js.map