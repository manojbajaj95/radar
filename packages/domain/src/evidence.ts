import type { JsonValue, SubjectRef, Timestamp } from './subjects.js';

export type EvidenceSource = {
  id: string;
  subject: SubjectRef;
  kind: 'web' | 'note' | 'document' | 'provider';
  title: string;
  url: string | null;
  originalRecordId: string | null;
  author: string | null;
  publishedAt: Timestamp | null;
  retrievedAt: Timestamp;
  classification: 'public' | 'confidential';
  provider: string | null;
  checksum: string | null;
  usageRights: string | null;
};

export type SourceSpan = {
  sourceId: string;
  quote: string;
  /** For example a paragraph, page, or provider field path. */
  locator: string | null;
};

export type KnowledgeAssertion = {
  id: string;
  subject: SubjectRef;
  predicate: string;
  value: JsonValue;
  type: 'fact' | 'observation' | 'belief' | 'unknown';
  status: 'proposed' | 'verified' | 'disputed' | 'superseded';
  sources: SourceSpan[];
  assertedBy: { type: 'member'; id: string } | { type: 'model'; runId: string; model: string };
  observedAt: Timestamp | null;
  knownAt: Timestamp;
  validFrom: Timestamp | null;
  validTo: Timestamp | null;
  confidence: number | null;
  supersedesAssertionId: string | null;
};

/** A saved assessment references fixed evidence, rather than a changing live profile. */
export type EvidenceSnapshot = {
  id: string;
  subject: SubjectRef;
  capturedAt: Timestamp;
  assertionIds: string[];
  sourceIds: string[];
};
