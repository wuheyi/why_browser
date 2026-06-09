/**
 * Server management commands
 */
import { Command } from 'commander';
import { type BrowserBackendName } from '../server/backends/index.js';
export interface StartDaemonOptions {
    backend?: BrowserBackendName | string;
    foreground?: boolean;
    profile?: string;
    url?: string;
    ephemeral?: boolean;
    controlPort?: number;
}
export declare function getPid(): number | null;
export declare function startDaemon(options?: StartDaemonOptions): Promise<{
    ok: boolean;
    pid?: number;
    message?: string;
    error?: string;
}>;
export declare function stopDaemon(): {
    ok: boolean;
    pid?: number;
    message?: string;
    error?: string;
};
export declare function registerServerCommands(program: Command): void;
//# sourceMappingURL=server.d.ts.map