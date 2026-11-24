import { z } from 'zod';
import { personSchema } from '@boldcap/domain/person';

export const signalSchema = z.object({
  url: z.httpUrl(),
  source: z.string().trim().min(1),
  title: z.string().trim().min(1),
  occurredAt: z.union([z.iso.date(), z.iso.datetime()]).optional(),
  observedAt: z.iso.datetime(),
  extra: z.record(z.string(), z.json()),
});

export const signalWithPeopleSchema = z.object({
  signal: signalSchema,
  people: z.array(personSchema),
});

export type Signal = z.infer<typeof signalSchema>;
export type SignalWithPeople = z.infer<typeof signalWithPeopleSchema>;
