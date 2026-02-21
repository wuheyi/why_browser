import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import * as readline from 'node:readline';
import { execaCommand } from 'execa';
import type { Logger } from 'pino';
import type { AppServerEvent, TurnExecutionResult } from '../types.js';

interface JsonRpcErrorPayload {
  code: number;
  message: string;
  data?: unknown;
}

interface JsonRpcResponse {
  id: string | number;
  result?: unknown;
  error?: JsonRpcErrorPayload;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  method: string;
}

interface NewConversationResponse {
  conversationId: string;
  model: string;
  reasoningEffort: string | null;
  rolloutPath: string;
}

interface ConversationSummary {
  conversationId: string;
  path: string;
  preview: string;
  timestamp: string | null;
}

interface ListConversationsResponse {
  items: ConversationSummary[];
  nextCursor: string | null;
}

interface ResumeConversationResponse {
  conversationId: string;
  model: string;
  initialMessages: unknown[] | null;
}

interface ConversationListenerResponse {
  subscriptionId: string;
}

interface AppServerClientOptions {
  command: string;
  cwd: string;
  requestTimeoutMs: number;
  logger: Logger;
  env?: NodeJS.ProcessEnv;
  clientName: string;
  clientVersion: string;
  baseInstructions?: string;
}

interface ApprovalRequest {
  method: string;
  requestId: string | number;
  conversationId: string;
}

function toError(value: unknown, fallback: string): Error {
  if (value instanceof Error) return value;
  return new Error(typeof value === 'string' && value.length > 0 ? value : fallback);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export class AppServerClient extends EventEmitter {
  private readonly command: string;
  private readonly cwd: string;
  private readonly requestTimeoutMs: number;
  private readonly logger: Logger;
  private readonly env: NodeJS.ProcessEnv;
  private readonly clientName: string;
  private readonly clientVersion: string;
  private readonly baseInstructions: string;
  private readonly defaultModel: string;

  private child: ReturnType<typeof execaCommand> | null = null;
  private stdoutReader: readline.Interface | null = null;
  private stderrReader: readline.Interface | null = null;
  private started = false;
  private initializing: Promise<void> | null = null;
  private shuttingDown = false;
  private restartTimer: NodeJS.Timeout | null = null;
  private nextRequestId = 1;
  private readonly pending = new Map<string | number, PendingRequest>();

  private readonly conversationRolloutPaths = new Map<string, string>();
  private readonly conversationSubscriptions = new Map<string, string>();

  constructor(options: AppServerClientOptions) {
    super();
    this.command = options.command;
    this.cwd = options.cwd;
    this.requestTimeoutMs = options.requestTimeoutMs;
    this.logger = options.logger;
    this.env = options.env ?? process.env;
    this.clientName = options.clientName;
    this.clientVersion = options.clientVersion;
    this.baseInstructions = options.baseInstructions ?? '';
    this.defaultModel = process.env.CODEX_MODEL?.trim() || 'gpt-5-codex';
  }

  async start(): Promise<void> {
    if (this.started) return;
    if (this.initializing) return this.initializing;

    this.initializing = this.spawnAndInitialize();
    try {
      await this.initializing;
    } finally {
      this.initializing = null;
    }
  }

  async stop(): Promise<void> {
    this.shuttingDown = true;
    this.started = false;

    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    this.rejectAllPending(new Error('App server client stopped'));

    this.stdoutReader?.close();
    this.stderrReader?.close();
    this.stdoutReader = null;
    this.stderrReader = null;

    if (this.child) {
      const child = this.child;
      this.child = null;
      child.kill('SIGTERM');
      try {
        await child;
      } catch {
        // ignored
      }
    }
  }

  private async spawnAndInitialize(): Promise<void> {
    this.shuttingDown = false;
    this.logger.info({ command: this.command, cwd: this.cwd }, 'starting codex app-server process');

    const child = execaCommand(this.command, {
      cwd: this.cwd,
      env: this.env,
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
      reject: false
    });

    this.child = child;

    child.on('exit', (code, signal) => {
      this.handleProcessExit(code, signal);
    });

    child.on('error', (error) => {
      this.logger.error({ error }, 'codex app-server process error');
    });

    if (!child.stdout || !child.stdin) {
      throw new Error('codex app-server stdio not available');
    }

    this.stdoutReader = readline.createInterface({ input: child.stdout });
    this.stderrReader = readline.createInterface({ input: child.stderr! });

    this.stdoutReader.on('line', (line) => this.handleStdoutLine(line));
    this.stderrReader.on('line', (line) => {
      this.logger.warn({ line }, 'codex app-server stderr');
    });

    await this.request('initialize', {
      clientInfo: {
        name: this.clientName,
        title: null,
        version: this.clientVersion
      }
    });

    this.sendNotification('initialized', {});
    this.started = true;
    this.emit('ready');
    this.logger.info('codex app-server initialized');
  }

  private handleProcessExit(code: number | null, signal: string | null): void {
    this.logger.warn({ code, signal }, 'codex app-server exited');

    this.started = false;
    this.child = null;
    this.stdoutReader?.close();
    this.stderrReader?.close();
    this.stdoutReader = null;
    this.stderrReader = null;

    this.conversationSubscriptions.clear();
    this.rejectAllPending(new Error(`codex app-server exited (code=${code ?? 'null'}, signal=${signal ?? 'null'})`));

    if (!this.shuttingDown) {
      this.emit('disconnected', { code, signal });
      this.scheduleRestart();
    }
  }

  private scheduleRestart(): void {
    if (this.restartTimer || this.shuttingDown) return;

    this.restartTimer = setTimeout(async () => {
      this.restartTimer = null;
      try {
        await this.start();
        this.emit('reconnected');
      } catch (error) {
        this.logger.error({ error }, 'failed to restart codex app-server; retrying');
        this.scheduleRestart();
      }
    }, 1000);
  }

  private sendPayload(payload: Record<string, unknown>): void {
    if (!this.child || !this.child.stdin || this.child.stdin.destroyed) {
      throw new Error('codex app-server is not running');
    }

    this.child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  private sendNotification(method: string, params: unknown): void {
    this.sendPayload({
      jsonrpc: '2.0',
      method,
      params
    });
  }

  private async request<T>(method: string, params: unknown): Promise<T> {
    if (!this.started && method !== 'initialize') {
      await this.start();
    }
    const id = this.nextRequestId++;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`App-server request timeout after ${this.requestTimeoutMs}ms (method=${method})`));
      }, this.requestTimeoutMs);

      this.pending.set(id, {
        resolve: (value: unknown) => resolve(value as T),
        reject,
        timer,
        method
      });

      try {
        this.sendPayload({
          jsonrpc: '2.0',
          id,
          method,
          params
        });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(toError(error, `Failed to send request for method=${method}`));
      }
    });
  }

  private rejectAllPending(error: Error): void {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(`${error.message} (method=${entry.method}, id=${id})`));
    }
    this.pending.clear();
  }

  private handleStdoutLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      this.logger.debug({ line: trimmed }, 'ignored non-json stdout line from app-server');
      return;
    }

    if (typeof payload.method === 'string') {
      this.handleIncomingMethod(payload);
      return;
    }

    if ('id' in payload && (('result' in payload) || ('error' in payload))) {
      this.handleIncomingResponse(payload as unknown as JsonRpcResponse);
      return;
    }

    this.logger.debug({ payload }, 'unrecognized message from app-server');
  }

  private handleIncomingResponse(response: JsonRpcResponse): void {
    const pending = this.pending.get(response.id);
    if (!pending) {
      this.logger.debug({ id: response.id }, 'received response for unknown request id');
      return;
    }

    clearTimeout(pending.timer);
    this.pending.delete(response.id);

    if (response.error) {
      pending.reject(
        new Error(
          `app-server error (${response.error.code}): ${response.error.message} (method=${pending.method}, id=${response.id})`
        )
      );
      return;
    }

    pending.resolve(response.result);
  }

  private handleIncomingMethod(message: Record<string, unknown>): void {
    const method = message.method as string;

    if (method.startsWith('codex/event/')) {
      this.handleCodexEvent(method, message);
      return;
    }

    if ((method === 'execCommandApproval' || method === 'applyPatchApproval') && ('id' in message)) {
      this.handleApprovalRequest(method, message);
      return;
    }

    if (
      (method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval')
      && ('id' in message)
    ) {
      this.handleV2ApprovalRequest(method, message);
      return;
    }

    if (method === 'item/tool/requestUserInput' && ('id' in message)) {
      this.handleToolRequestUserInput(message);
      return;
    }

    if (method === 'item/tool/call' && ('id' in message)) {
      this.handleDynamicToolCall(message);
      return;
    }

    this.logger.debug({ method, message }, 'received unhandled app-server notification/request');
  }

  private handleCodexEvent(method: string, message: Record<string, unknown>): void {
    const eventType = method.replace('codex/event/', '');
    const params = isObject(message.params) ? message.params : {};
    const msg = isObject(params.msg) ? params.msg : {};

    const conversationId = typeof params.conversationId === 'string' ? params.conversationId : '';
    const eventId = typeof params.id === 'string' || typeof params.id === 'number' ? String(params.id) : randomUUID();

    const event: AppServerEvent = {
      method,
      eventType,
      conversationId,
      eventId,
      msg,
      raw: message
    };

    if (eventType === 'session_configured') {
      const rolloutPath = typeof msg.rollout_path === 'string' ? msg.rollout_path : null;
      if (conversationId && rolloutPath) {
        this.conversationRolloutPaths.set(conversationId, rolloutPath);
      }
    }

    if (eventType === 'conversation_path') {
      const eventConversationId = typeof msg.conversation_id === 'string' ? msg.conversation_id : conversationId;
      const path = typeof msg.path === 'string' ? msg.path : null;
      if (eventConversationId && path) {
        this.conversationRolloutPaths.set(eventConversationId, path);
      }
    }

    if (eventType === 'exec_approval_request' || eventType === 'apply_patch_approval_request') {
      const approval: ApprovalRequest = {
        method: eventType,
        requestId: eventId,
        conversationId
      };
      this.emit('approval-requested', approval);
    }

    this.emit('event', event);
  }

  private handleApprovalRequest(method: string, message: Record<string, unknown>): void {
    const requestId = message.id as string | number;
    const params = isObject(message.params) ? message.params : {};
    const conversationId = typeof params.conversationId === 'string' ? params.conversationId : '';

    this.emit('approval-requested', {
      method,
      requestId,
      conversationId
    } satisfies ApprovalRequest);

    try {
      this.sendPayload({
        jsonrpc: '2.0',
        id: requestId,
        result: {
          decision: 'denied'
        }
      });
    } catch (error) {
      this.logger.error({ error, method, requestId }, 'failed to deny approval request');
    }
  }

  private handleV2ApprovalRequest(method: string, message: Record<string, unknown>): void {
    const requestId = message.id as string | number;
    const params = isObject(message.params) ? message.params : {};
    const conversationId = typeof params.threadId === 'string' ? params.threadId : '';

    this.emit('approval-requested', {
      method,
      requestId,
      conversationId
    } satisfies ApprovalRequest);

    try {
      this.sendPayload({
        jsonrpc: '2.0',
        id: requestId,
        result: {
          decision: 'decline'
        }
      });
    } catch (error) {
      this.logger.error({ error, method, requestId }, 'failed to deny v2 approval request');
    }
  }

  private handleToolRequestUserInput(message: Record<string, unknown>): void {
    const requestId = message.id as string | number;
    try {
      this.sendPayload({
        jsonrpc: '2.0',
        id: requestId,
        result: {
          answers: {}
        }
      });
    } catch (error) {
      this.logger.error({ error, requestId }, 'failed to auto-respond requestUserInput');
    }
  }

  private handleDynamicToolCall(message: Record<string, unknown>): void {
    const requestId = message.id as string | number;
    try {
      this.sendPayload({
        jsonrpc: '2.0',
        id: requestId,
        result: {
          success: false,
          contentItems: [
            {
              type: 'inputText',
              text: 'Dynamic tool calls are not supported in this Telegram bot client.'
            }
          ]
        }
      });
    } catch (error) {
      this.logger.error({ error, requestId }, 'failed to respond dynamic tool call');
    }
  }

  async createConversation(): Promise<NewConversationResponse> {
    const response = await this.request<NewConversationResponse>('newConversation', {
      model: this.defaultModel,
      profile: null,
      cwd: this.cwd,
      approvalPolicy: 'never',
      sandbox: 'danger-full-access',
      config: null,
      baseInstructions: this.baseInstructions || null,
      includePlanTool: null,
      includeApplyPatchTool: null
    });

    if (response.rolloutPath) {
      this.conversationRolloutPaths.set(response.conversationId, response.rolloutPath);
    }

    return response;
  }

  async listConversations(cursor: string | null = null, pageSize: number | null = 50): Promise<ListConversationsResponse> {
    return this.request<ListConversationsResponse>('listConversations', {
      pageSize,
      cursor,
      modelProviders: null
    });
  }

  async listAllConversations(maxPages = 10, pageSize = 50): Promise<ConversationSummary[]> {
    const all: ConversationSummary[] = [];
    let cursor: string | null = null;

    for (let i = 0; i < maxPages; i += 1) {
      const result = await this.listConversations(cursor, pageSize);
      all.push(...result.items);
      cursor = result.nextCursor;
      if (!cursor) break;
    }

    for (const item of all) {
      this.conversationRolloutPaths.set(item.conversationId, item.path);
    }

    return all;
  }

  async resumeConversation(path: string): Promise<ResumeConversationResponse> {
    const response = await this.request<ResumeConversationResponse>('resumeConversation', {
      path,
      overrides: {
        model: this.defaultModel,
        profile: null,
        cwd: this.cwd,
        approvalPolicy: 'never',
        sandbox: 'danger-full-access',
        config: null,
        baseInstructions: this.baseInstructions || null,
        includePlanTool: null,
        includeApplyPatchTool: null
      }
    });
    this.conversationRolloutPaths.set(response.conversationId, path);
    return response;
  }

  async ensureConversationReady(conversationId: string): Promise<void> {
    if (this.conversationRolloutPaths.has(conversationId)) {
      return;
    }

    const conversations = await this.listAllConversations();
    const match = conversations.find((item) => item.conversationId === conversationId);
    if (!match) {
      throw new Error(`Conversation not found: ${conversationId}`);
    }

    await this.resumeConversation(match.path);
  }

  async sendUserMessage(conversationId: string, text: string): Promise<void> {
    await this.request<Record<string, never>>('sendUserMessage', {
      conversationId,
      items: [
        {
          type: 'text',
          data: {
            text,
            text_elements: []
          }
        }
      ]
    });
  }

  async sendUserTurn(conversationId: string, text: string): Promise<void> {
    const baseParams = {
      conversationId,
      items: [
        {
          type: 'text',
          data: {
            text,
            text_elements: []
          }
        }
      ],
      cwd: this.cwd,
      approvalPolicy: 'never',
      model: this.defaultModel,
      effort: null,
      summary: 'auto',
      outputSchema: null
    } as const;

    try {
      await this.request<Record<string, never>>('sendUserTurn', {
        ...baseParams,
        sandboxPolicy: {
          mode: 'danger-full-access'
        }
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const shouldRetryWithType =
        message.includes('missing field `type`')
        || message.includes('Invalid request (method=sendUserTurn');

      if (!shouldRetryWithType) {
        throw error;
      }

      await this.request<Record<string, never>>('sendUserTurn', {
        ...baseParams,
        sandboxPolicy: {
          type: 'danger-full-access'
        }
      });
    }
  }

  async interruptConversation(conversationId: string): Promise<{ abortReason: string }> {
    return this.request<{ abortReason: string }>('interruptConversation', {
      conversationId
    });
  }

  async ensureConversationListener(conversationId: string): Promise<string> {
    const existing = this.conversationSubscriptions.get(conversationId);
    if (existing) return existing;

    const created = await this.request<ConversationListenerResponse>('addConversationListener', {
      conversationId,
      experimentalRawEvents: false
    });

    this.conversationSubscriptions.set(conversationId, created.subscriptionId);
    return created.subscriptionId;
  }

  async removeConversationListener(conversationId: string): Promise<void> {
    const subscriptionId = this.conversationSubscriptions.get(conversationId);
    if (!subscriptionId) return;

    await this.request<Record<string, never>>('removeConversationListener', {
      subscriptionId
    });
    this.conversationSubscriptions.delete(conversationId);
  }

  async waitForTurnResult(
    conversationId: string,
    timeoutMs: number,
    onTurnEvent?: (event: AppServerEvent) => void
  ): Promise<TurnExecutionResult> {
    return new Promise<TurnExecutionResult>((resolve) => {
      let lastMessage = '';
      let streamError = '';
      let timeout: NodeJS.Timeout | null = null;

      const finish = (result: TurnExecutionResult): void => {
        if (timeout) {
          clearTimeout(timeout);
          timeout = null;
        }
        this.off('event', onEventListener);
        this.off('approval-requested', onApproval);
        resolve(result);
      };

      const resetTimeout = (): void => {
        if (timeoutMs <= 0) return;
        if (timeout) clearTimeout(timeout);
        timeout = setTimeout(() => {
          finish({
            status: 'failed',
            output: '',
            reason: streamError || `turn timed out after ${timeoutMs}ms without new events`
          });
        }, timeoutMs);
      };

      const onApproval = (payload: ApprovalRequest): void => {
        if (payload.conversationId && payload.conversationId !== conversationId) {
          return;
        }
        resetTimeout();
        finish({
          status: 'approval_requested',
          output: '',
          reason: `${payload.method}`
        });
      };

      const onEventListener = (event: AppServerEvent): void => {
        if (event.conversationId !== conversationId) return;
        resetTimeout();
        if (onTurnEvent) {
          try {
            onTurnEvent(event);
          } catch (error) {
            this.logger.warn(
              { error: error instanceof Error ? error.message : String(error) },
              'waitForTurnResult onEvent callback failed'
            );
          }
        }

        switch (event.eventType) {
          case 'agent_message_delta': {
            const delta = typeof event.msg.delta === 'string' ? event.msg.delta : '';
            lastMessage += delta;
            break;
          }
          case 'agent_message': {
            const message = typeof event.msg.message === 'string' ? event.msg.message : '';
            if (message) {
              lastMessage = message;
            }
            break;
          }
          case 'task_complete': {
            const finalMessage = typeof event.msg.last_agent_message === 'string'
              ? event.msg.last_agent_message
              : lastMessage;
            finish({
              status: 'completed',
              output: finalMessage || ''
            });
            break;
          }
          case 'turn_aborted': {
            const reason = typeof event.msg.reason === 'string' ? event.msg.reason : 'interrupted';
            finish({
              status: 'aborted',
              output: '',
              reason
            });
            break;
          }
          case 'error': {
            const message = typeof event.msg.message === 'string' ? event.msg.message : 'unknown error';
            finish({
              status: 'failed',
              output: '',
              reason: message
            });
            break;
          }
          case 'stream_error': {
            streamError = typeof event.msg.message === 'string' ? event.msg.message : 'stream error';
            break;
          }
          case 'exec_approval_request':
          case 'apply_patch_approval_request': {
            finish({
              status: 'approval_requested',
              output: '',
              reason: event.eventType
            });
            break;
          }
          default:
            break;
        }
      };
      resetTimeout();

      this.on('event', onEventListener);
      this.on('approval-requested', onApproval);
    });
  }

  // Compatibility wrappers aligned with the initial integration plan naming.
  async sessionNew(): Promise<NewConversationResponse> {
    return this.createConversation();
  }

  async conversationCreate(): Promise<NewConversationResponse> {
    return this.createConversation();
  }

  async conversationList(): Promise<ConversationSummary[]> {
    return this.listAllConversations();
  }

  async conversationGet(conversationId: string): Promise<ConversationSummary | null> {
    const items = await this.listAllConversations();
    return items.find((item) => item.conversationId === conversationId) ?? null;
  }

  async turnCreate(conversationId: string, prompt: string): Promise<void> {
    await this.sendUserTurn(conversationId, prompt);
  }

  async turnAbort(conversationId: string): Promise<{ abortReason: string }> {
    return this.interruptConversation(conversationId);
  }
}
