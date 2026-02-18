import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Logger } from 'pino';
import { SessionState } from '../types.js';

interface StateFileSchema {
  chatStates: Record<string, SessionState>;
}

export class SessionManager {
  private readonly stateFile: string;
  private readonly logger: Logger;
  private readonly chatStates = new Map<number, SessionState>();

  constructor(stateFile: string, logger: Logger) {
    this.stateFile = stateFile;
    this.logger = logger;
  }

  async init(): Promise<void> {
    await mkdir(path.dirname(this.stateFile), { recursive: true });
    try {
      const raw = await readFile(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw) as StateFileSchema;
      const entries = Object.entries(parsed.chatStates ?? {});
      for (const [chatIdRaw, state] of entries) {
        const chatId = Number.parseInt(chatIdRaw, 10);
        if (Number.isNaN(chatId)) continue;
        this.chatStates.set(chatId, state);
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        this.logger.warn({ error }, 'failed to load session state file; starting with empty state');
      }
    }
  }

  get(chatId: number): SessionState {
    const existing = this.chatStates.get(chatId);
    if (existing) return existing;

    const created: SessionState = {
      chatId,
      activeConversationId: null,
      activeSessionId: null,
      updatedAt: new Date().toISOString()
    };
    this.chatStates.set(chatId, created);
    return created;
  }

  async setActiveConversation(chatId: number, conversationId: string): Promise<SessionState> {
    const state = this.get(chatId);
    state.activeConversationId = conversationId;
    state.updatedAt = new Date().toISOString();
    await this.persist();
    return state;
  }

  async setActiveSession(chatId: number, sessionId: string | null): Promise<SessionState> {
    const state = this.get(chatId);
    state.activeSessionId = sessionId;
    state.updatedAt = new Date().toISOString();
    await this.persist();
    return state;
  }

  async clear(chatId: number): Promise<void> {
    this.chatStates.delete(chatId);
    await this.persist();
  }

  async persist(): Promise<void> {
    const tmpPath = `${this.stateFile}.tmp`;
    const payload: StateFileSchema = {
      chatStates: Object.fromEntries(this.chatStates.entries())
    };
    await writeFile(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    await rename(tmpPath, this.stateFile);
  }
}
