/**
 * JSON output utilities for browser-cli
 */
export interface SuccessResult<T = unknown> {
    success: true;
    data: T;
}
export interface ErrorResult {
    success: false;
    error: string;
}
export type Result<T = unknown> = SuccessResult<T> | ErrorResult;
export declare function outputSuccess<T>(data: T): void;
export declare function outputError(error: string): void;
export declare function output<T>(result: Result<T>): void;
//# sourceMappingURL=output.d.ts.map