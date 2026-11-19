/** A founder can exist independently of any company or investment opportunity. */
export type SubjectRef =
  | { type: 'person'; id: string }
  | { type: 'company'; id: string }
  | { type: 'deal'; id: string };

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** Timestamp strings at adapter boundaries must be ISO 8601 UTC. */
export type Timestamp = string;
