import PQueue from 'p-queue';
import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import { Job } from '../types.js';

export class JobQueue {
  private readonly queue: PQueue;
  private readonly queueLimit: number;
  private readonly logger: Logger;
  private currentJob: Job | null = null;
  private currentCanceler: (() => Promise<void>) | null = null;

  constructor(queueLimit: number, logger: Logger) {
    this.queueLimit = queueLimit;
    this.logger = logger;
    this.queue = new PQueue({ concurrency: 1 });
  }

  get pending(): number {
    return this.queue.pending;
  }

  get size(): number {
    return this.queue.size;
  }

  get runningJob(): Job | null {
    return this.currentJob;
  }

  canEnqueue(): boolean {
    return this.queue.pending + this.queue.size < this.queueLimit;
  }

  enqueue(
    chatId: number,
    conversationId: string,
    userText: string,
    runner: (job: Job) => Promise<void>
  ): { job: Job; position: number; task: Promise<void> } {
    const position = this.queue.pending + this.queue.size + 1;
    const job: Job = {
      jobId: randomUUID(),
      chatId,
      conversationId,
      userText,
      status: 'queued',
      createdAt: new Date().toISOString(),
      startedAt: null,
      endedAt: null,
      turnId: null
    };

    const task = this.queue.add(async () => {
      job.status = 'running';
      job.startedAt = new Date().toISOString();
      this.currentJob = job;

      try {
        await runner(job);
        if (job.status === 'running') {
          job.status = 'completed';
        }
      } catch (error) {
        if ((job.status as string) !== 'cancelled') {
          job.status = 'failed';
        }
        throw error;
      } finally {
        job.endedAt = new Date().toISOString();
        this.currentJob = null;
        this.currentCanceler = null;
      }
    }) as Promise<void>;

    task.catch((error) => {
      this.logger.warn({ error, jobId: job.jobId }, 'queued job failed');
    });

    return { job, position, task };
  }

  bindCurrentCanceler(canceler: (() => Promise<void>) | null): void {
    this.currentCanceler = canceler;
  }

  async cancelCurrent(): Promise<Job | null> {
    if (!this.currentJob || !this.currentCanceler) {
      return null;
    }

    this.currentJob.status = 'cancelled';
    await this.currentCanceler();
    return this.currentJob;
  }
}
