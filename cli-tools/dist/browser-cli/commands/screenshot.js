/**
 * Screenshot command - capture viewport/full-page screenshots
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { executeCommand } from '../websocket/client.js';
import { outputSuccess, outputError } from '../utils/output.js';
function decodeScreenshotDataUrl(dataUrl) {
    const matched = dataUrl.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=]+)$/);
    if (!matched) {
        throw new Error('Unsupported screenshot dataUrl format');
    }
    return Buffer.from(matched[1], 'base64');
}
export function registerScreenshotCommand(program) {
    program
        .command('screenshot')
        .description('Capture screenshot of current page')
        .option('--full-page', 'Capture full-page long screenshot')
        .option('--scroll', 'Alias of --full-page (scrolling screenshot)')
        .option('--scale <n>', 'Capture scale multiplier (e.g., 2 for clearer image)')
        .option('--output <path>', 'Write PNG file to path (e.g., artifacts/snap.png)')
        .action(async (options) => {
        try {
            const fullPage = options.fullPage === true || options.scroll === true;
            let requestedScale;
            if (typeof options.scale === 'string' && options.scale.trim().length > 0) {
                const value = Number.parseFloat(options.scale);
                if (!Number.isFinite(value) || value <= 0) {
                    outputError('Invalid --scale value. It must be > 0.');
                    return;
                }
                requestedScale = value;
            }
            const response = await executeCommand('screenshot', {
                fullPage,
                scale: requestedScale
            });
            if (!response.success) {
                outputError(response.error || 'Screenshot failed');
                return;
            }
            const data = (response.data || {});
            const dataUrl = typeof data.dataUrl === 'string' ? data.dataUrl : '';
            if (!dataUrl) {
                outputError('Screenshot dataUrl missing in response');
                return;
            }
            if (typeof options.output === 'string' && options.output.trim().length > 0) {
                const outputPath = path.resolve(options.output.trim());
                await mkdir(path.dirname(outputPath), { recursive: true });
                await writeFile(outputPath, decodeScreenshotDataUrl(dataUrl));
                outputSuccess({
                    path: outputPath,
                    format: data.format || 'png',
                    method: data.method || 'unknown',
                    full_page: data.fullPage === true || fullPage,
                    scale: typeof data.scale === 'number' ? data.scale : requestedScale || null,
                    requested_scale: requestedScale || null,
                    content_size: data.contentSize,
                    warning: data.warning || null
                });
                return;
            }
            outputSuccess(data);
        }
        catch (err) {
            outputError(err instanceof Error ? err.message : String(err));
        }
    });
}
//# sourceMappingURL=screenshot.js.map