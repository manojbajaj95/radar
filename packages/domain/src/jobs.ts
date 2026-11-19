import type { JsonValue, SubjectRef, Timestamp } from './subjects.js';

/** Execution metadata contract only; no scheduler or persistence is implied. */
export type JobRun = {
  id: string;
  operation: 'research' | 'memory_ingestion' | 'assessment' | 'monitoring' | 'sourcing';
  subject: SubjectRef | null;
  idempotencyKey: string;
  requestedById: string;
  requestedAt: Timestamp;
  attempt: number;
  maxAttempts: number;
  cursor: JsonValue;
} & (
  | { status: 'pending'; startedAt: null }
  | { status: 'running'; startedAt: Timestamp; heartbeatAt: Timestamp }
  | { status: 'succeeded'; startedAt: Timestamp; finishedAt: Timestamp; resultIds: string[] }
  | { status: 'failed'; startedAt: Timestamp; finishedAt: Timestamp; error: { code: string; message: string; retryable: boolean } }
);
