import { executeCommand } from '../../websocket/client.js';
export async function runBrowserAction(action, params = {}) {
    const response = await executeCommand(action, params);
    if (!response.success) {
        throw new Error(response.error || `${action} failed`);
    }
    if (!response.data || typeof response.data !== 'object') {
        return {};
    }
    return response.data;
}
export function normalizeRef(ref) {
    const trimmed = ref.trim();
    if (/^@e\d+$/i.test(trimmed))
        return trimmed.slice(1).toLowerCase();
    if (/^ref=e\d+$/i.test(trimmed))
        return trimmed.slice(4).toLowerCase();
    return trimmed.toLowerCase();
}
export function refOrSelector(target) {
    const trimmed = target.trim();
    if (/^(@e\d+|e\d+|ref=e\d+)$/i.test(trimmed)) {
        return { ref: normalizeRef(trimmed) };
    }
    return { selector: target };
}
export async function navigate(url) {
    await runBrowserAction('navigate', { url });
}
export async function navigateFresh(url) {
    await navigate('about:blank');
    await waitMs(160);
    await navigate(url);
}
export async function waitMs(ms) {
    await runBrowserAction('wait', { ms });
}
export async function scrollDown(amount) {
    await runBrowserAction('scroll', { direction: 'down', amount });
}
export async function scrollIntoView(target) {
    await runBrowserAction('scrollIntoView', refOrSelector(target));
}
export async function pressKey(key) {
    await runBrowserAction('press', { key });
}
export async function getUrl() {
    const data = await runBrowserAction('getPageInfo', { type: 'url' });
    return typeof data.url === 'string' ? data.url : '';
}
export async function getTitle() {
    const data = await runBrowserAction('getPageInfo', { type: 'title' });
    return typeof data.title === 'string' ? data.title : '';
}
export async function getCount(selector) {
    const data = await runBrowserAction('getCount', { selector });
    const count = data.count;
    return typeof count === 'number' ? count : 0;
}
export async function isVisible(target) {
    const data = await runBrowserAction('isVisible', refOrSelector(target));
    return data.visible === true;
}
export async function getHtml(selector, outer = true) {
    const data = await runBrowserAction('getHtml', { selector, outer });
    return typeof data.html === 'string' ? data.html : '';
}
export async function getText(selector) {
    const data = await runBrowserAction('getText', { selector });
    return typeof data.text === 'string' ? data.text : '';
}
export async function click(target, options = {}) {
    await runBrowserAction('click', { ...refOrSelector(target), ...options });
}
export async function touchClick(target) {
    await click(target, { inputMode: 'touch' });
}
export async function syntheticClick(target, inputMode = 'mouse') {
    await click(target, { inputMode, trusted: false });
}
export async function fill(target, text) {
    await runBrowserAction('fill', { ...refOrSelector(target), text });
}
export async function snapshot(options = {}) {
    const payload = {
        interactive: options.interactive ?? true,
        compact: options.compact ?? true,
        depth: options.depth ?? 6,
        selector: options.selector || '',
        maxRefs: options.maxRefs ?? 80,
        maxChars: options.maxChars ?? 12000,
        cursor: options.cursor ?? false,
        inView: options.fullPage === true ? false : undefined
    };
    const data = await runBrowserAction('snapshot', payload);
    return typeof data.snapshot === 'string' ? data.snapshot : '';
}
export async function takeScreenshotData(fullPage = false, scale) {
    const payload = { fullPage };
    if (typeof scale === 'number' && Number.isFinite(scale) && scale > 0) {
        payload.scale = scale;
    }
    const data = await runBrowserAction('screenshot', payload);
    const value = data.dataUrl;
    if (typeof value !== 'string' || !value.startsWith('data:image/')) {
        throw new Error('Screenshot dataUrl missing in response');
    }
    return {
        dataUrl: value,
        method: typeof data.method === 'string' ? data.method : undefined,
        warning: typeof data.warning === 'string' ? data.warning : undefined,
        scale: typeof data.scale === 'number' ? data.scale : undefined,
        requestedScale: typeof data.requestedScale === 'number' ? data.requestedScale : undefined,
        devicePixelRatio: typeof data.devicePixelRatio === 'number' ? data.devicePixelRatio : undefined
    };
}
export function decodeScreenshotDataUrl(dataUrl) {
    const matched = dataUrl.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=]+)$/);
    if (!matched) {
        throw new Error('Unsupported screenshot dataUrl format');
    }
    return Buffer.from(matched[1], 'base64');
}
export function safePathToken(value) {
    return value.replace(/[^a-zA-Z0-9._-]+/g, '_');
}
export async function getPageMeta() {
    const [url, title] = await Promise.all([
        getUrl().catch(() => ''),
        getTitle().catch(() => '')
    ]);
    return { url, title };
}
//# sourceMappingURL=browserActions.js.map