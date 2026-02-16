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

export function outputSuccess<T>(data: T): void {
  const result: SuccessResult<T> = { success: true, data };
  console.log(JSON.stringify(result));
}

export function outputError(error: string): void {
  const result: ErrorResult = { success: false, error };
  console.log(JSON.stringify(result));
  process.exit(1);
}

export function output<T>(result: Result<T>): void {
  console.log(JSON.stringify(result));
  if (!result.success) {
    process.exit(1);
  }
}
