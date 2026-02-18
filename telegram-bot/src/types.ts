export interface BotConfig {
  telegramToken: string;
  allowedUserIds: Set<number> | null;
  codexAppServerCmd: string;
  codexAppServerCwd: string;
  codexHome?: string;
  telegramMediaPathPolicy: TelegramMediaPathPolicy;
  telegramImageSendMode: TelegramImageSendMode;
  stateFile: string;
  queueLimit: number;
  maxTelegramMsgLen: number;
  appServerRequestTimeoutMs: number;
  turnTimeoutMs: number;
  browserCliHealthcheckCmd: string;
  browserHealthcheckTimeoutMs: number;
  appServerClientName: string;
  appServerClientVersion: string;
}

export interface SessionState {
  chatId: number;
  activeConversationId: string | null;
  activeSessionId: string | null;
  updatedAt: string;
}

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface Job {
  jobId: string;
  chatId: number;
  conversationId: string;
  userText: string;
  status: JobStatus;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  turnId: string | null;
}

export interface AppServerEvent {
  method: string;
  eventType: string;
  conversationId: string;
  eventId: string;
  msg: Record<string, unknown>;
  raw: Record<string, unknown>;
}

export interface TurnExecutionResult {
  status: 'completed' | 'failed' | 'aborted' | 'approval_requested';
  output: string;
  reason?: string;
}

export type TelegramMediaPathPolicy = 'workspace_only' | 'absolute_any' | 'artifacts_only';
export type TelegramImageSendMode = 'photo' | 'document';
