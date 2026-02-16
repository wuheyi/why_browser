/**
 * Information retrieval commands
 */
import { executeCommand } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';
function normalizeRef(ref) {
    const trimmed = ref.trim();
    if (/^@e\d+$/i.test(trimmed))
        return trimmed.slice(1).toLowerCase();
    if (/^ref=e\d+$/i.test(trimmed))
        return trimmed.slice(4).toLowerCase();
    return trimmed.toLowerCase();
}
function refOrSelector(target) {
    const trimmed = target.trim();
    if (/^(@e\d+|e\d+|ref=e\d+)$/i.test(trimmed)) {
        return { ref: normalizeRef(trimmed) };
    }
    return { selector: target };
}
async function runInfoCommand(action, params) {
    try {
        const response = await executeCommand(action, params);
        if (response.success) {
            outputSuccess(response.data);
        }
        else {
            outputError(response.error || `${action} failed`);
        }
    }
    catch (err) {
        outputError(err instanceof Error ? err.message : String(err));
    }
}
export function registerInfoCommands(program) {
    // get-title
    program
        .command('get-title')
        .description('Get page title')
        .action(async () => {
        await runInfoCommand('getPageInfo', { type: 'title' });
    });
    // get-url
    program
        .command('get-url')
        .description('Get current URL')
        .action(async () => {
        await runInfoCommand('getPageInfo', { type: 'url' });
    });
    // get-text
    program
        .command('get-text <ref>')
        .description('Get text content of an element')
        .action(async (ref) => {
        await runInfoCommand('getText', refOrSelector(ref));
    });
    // get-value
    program
        .command('get-value <ref>')
        .description('Get value of an input element')
        .action(async (ref) => {
        await runInfoCommand('getValue', refOrSelector(ref));
    });
    // get-html
    program
        .command('get-html <ref>')
        .description('Get HTML of an element')
        .option('--outer', 'Get outer HTML instead of inner')
        .action(async (ref, options) => {
        await runInfoCommand('getHtml', { ...refOrSelector(ref), outer: options.outer === true });
    });
    // get-attr
    program
        .command('get-attr <ref> <attr>')
        .description('Get attribute value of an element')
        .action(async (ref, attr) => {
        await runInfoCommand('getAttr', { ...refOrSelector(ref), attr });
    });
    // get-count
    program
        .command('get-count <selector>')
        .description('Count elements matching selector')
        .action(async (selector) => {
        await runInfoCommand('getCount', { selector });
    });
    // get-box
    program
        .command('get-box <ref>')
        .description('Get bounding box of an element')
        .action(async (ref) => {
        await runInfoCommand('getBox', refOrSelector(ref));
    });
    // is-visible
    program
        .command('is-visible <ref>')
        .description('Check if an element is visible')
        .action(async (ref) => {
        await runInfoCommand('isVisible', refOrSelector(ref));
    });
    // eval - Execute JavaScript in page context
    program
        .command('eval <code>')
        .description('Execute JavaScript code in page context (including Shadow DOM)')
        .action(async (code) => {
        await runInfoCommand('eval', { code });
    });
    // download-image - Download image from page (supports Shadow DOM)
    program
        .command('download-image')
        .description('Download the largest image from page (supports Shadow DOM like Gemini)')
        .option('--url <url>', 'Specific image URL to download')
        .option('--filename <name>', 'Custom filename for the download')
        .action(async (options) => {
        await runInfoCommand('downloadImage', {
            url: options.url,
            filename: options.filename,
            largest: true
        });
    });
}
//# sourceMappingURL=info.js.map