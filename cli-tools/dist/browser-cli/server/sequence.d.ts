export interface SequenceStep {
    action: string;
    params: Record<string, unknown>;
    label?: string;
    delayMs?: number;
    timeoutMs?: number;
}
export interface SequenceExecutionResult {
    success: boolean;
    count: number;
    completed: number;
    stoppedAt?: number;
    error?: string;
    results: Array<{
        index: number;
        action: string;
        label?: string;
        success: boolean;
        result: unknown;
        durationMs: number;
    }>;
}
export declare function isActionResultSuccess(result: unknown): boolean;
export declare function normalizeSequenceActions(value: unknown): SequenceStep[];
export declare function executeActionSequence(params: Record<string, unknown>, executeStep: (action: string, params: Record<string, unknown>, timeout: number) => Promise<unknown>, timeout: number): Promise<SequenceExecutionResult>;
//# sourceMappingURL=sequence.d.ts.map