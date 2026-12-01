import type { DatabaseSync } from "node:sqlite";
import { readRadarDatabase, writeRadarDatabase } from "./database.ts";

function findThread(db: DatabaseSync, id: string) {
  const row = db.prepare("SELECT person_id, messages_json, revision FROM chat_threads WHERE id = ?").get(id);
  return row ? {
    personId: typeof row.person_id === "string" ? row.person_id : undefined,
    messages: JSON.parse(String(row.messages_json)) as unknown,
    revision: Number(row.revision),
  } : null;
}

export function readChatThreads(path: string, threadId: string) {
  return readRadarDatabase(path, (db, version) => {
    if (version < 7) return { recent: [], thread: null };
    const recent = db.prepare(`
      SELECT id, title FROM chat_threads ORDER BY updated_at DESC, id
    `).all().map((row) => ({ id: String(row.id), title: String(row.title) }));
    return { recent, thread: findThread(db, threadId) };
  }) ?? { recent: [], thread: null };
}

export function readChatThread(path: string, id: string) {
  return readRadarDatabase(path, (db, version) => version >= 7 ? findThread(db, id) : null);
}

export function createChatThread(path: string, thread: { id: string; personId?: string; title: string; messages: unknown[] }) {
  return writeRadarDatabase(path, (db) => db.prepare(`
    INSERT INTO chat_threads (id, person_id, title, messages_json, revision, updated_at)
    VALUES (?, ?, ?, ?, 1, ?)
    ON CONFLICT (id) DO NOTHING
  `).run(thread.id, thread.personId ?? null, thread.title, JSON.stringify(thread.messages), new Date().toISOString()).changes === 1);
}

export function updateChatThread(path: string, id: string, revision: number, messages: unknown[]) {
  return writeRadarDatabase(path, (db) => db.prepare(`
    UPDATE chat_threads SET messages_json = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND revision = ?
  `).run(JSON.stringify(messages), new Date().toISOString(), id, revision).changes === 1);
}
