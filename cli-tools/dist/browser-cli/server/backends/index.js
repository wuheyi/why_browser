import { AgentBrowserBackend, AGENT_BROWSER_PORT } from './agentBrowser.js';
import { ExtensionBackend } from './extension.js';
export function normalizeBackendName(value) {
    return value === 'extension' ? 'extension' : 'agent-browser';
}
export function defaultDaemonOptions() {
    const backend = normalizeBackendName(process.env.BROWSER_CLI_BACKEND);
    const controlPort = Number.parseInt(process.env.BROWSER_CLI_AGENT_CONTROL_PORT || String(AGENT_BROWSER_PORT), 10);
    return {
        backend,
        agent: {
            controlPort: Number.isFinite(controlPort) && controlPort > 0 ? controlPort : AGENT_BROWSER_PORT,
            profile: process.env.BROWSER_CLI_AGENT_PROFILE || 'agent-default',
            initialUrl: process.env.BROWSER_CLI_AGENT_URL || undefined,
            ephemeral: process.env.BROWSER_CLI_AGENT_EPHEMERAL === '1',
            agentBrowserDir: process.env.BROWSER_CLI_AGENT_BROWSER_DIR || undefined,
            agentBrowserApp: process.env.BROWSER_CLI_AGENT_BROWSER_APP || undefined,
            controlToken: process.env.BROWSER_CLI_AGENT_CONTROL_TOKEN || undefined
        }
    };
}
export function createBackend(options) {
    if (options.backend === 'extension')
        return new ExtensionBackend();
    return new AgentBrowserBackend(options.agent);
}
export { AGENT_BROWSER_PORT } from './agentBrowser.js';
export { resolveAgentBrowserLaunchTarget } from './agentBrowser.js';
export { EXTENSION_PORT } from './extension.js';
//# sourceMappingURL=index.js.map