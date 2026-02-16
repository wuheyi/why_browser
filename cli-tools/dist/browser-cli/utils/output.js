/**
 * JSON output utilities for browser-cli
 */
export function outputSuccess(data) {
    const result = { success: true, data };
    console.log(JSON.stringify(result));
}
export function outputError(error) {
    const result = { success: false, error };
    console.log(JSON.stringify(result));
    process.exit(1);
}
export function output(result) {
    console.log(JSON.stringify(result));
    if (!result.success) {
        process.exit(1);
    }
}
//# sourceMappingURL=output.js.map