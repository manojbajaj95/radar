import { randomUUID } from "node:crypto";
import { z } from "zod";

import {
  getRadarAuth, getRadarSession, openRadarAuthDatabase, radarPasswordMaxLength, radarPasswordMinLength,
} from "./auth";
import { RequestError } from "./request";

export type RadarAccount = { id: string; name: string; email: string; role: "admin" | "user" };

const password = z.string().min(radarPasswordMinLength).max(radarPasswordMaxLength);
const accountChange = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("create"),
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    role: z.enum(["user", "admin"]),
    password,
  }),
  z.object({ operation: z.literal("set-password"), id: z.string().min(1), password }),
  z.object({ operation: z.literal("delete"), id: z.string().min(1) }),
]);

let accountDatabase: ReturnType<typeof openRadarAuthDatabase> | undefined;

function getAccountDatabase() {
  return accountDatabase ??= openRadarAuthDatabase();
}

export async function getRadarAdminSession(headers: Headers) {
  const session = await getRadarSession(headers);
  return session?.user.role === "admin" ? session : null;
}

export async function listRadarAccounts(headers: Headers) {
  const session = await getRadarAdminSession(headers);
  if (!session) return null;
  const rows = getAccountDatabase().prepare(`
    SELECT id, name, email, role FROM "user" ORDER BY name COLLATE NOCASE, email
  `).all() as RadarAccount[];
  const accounts = rows.map(({ id, name, email, role }) => ({ id, name, email, role }));
  return { accounts, currentUserId: session.user.id };
}

export async function changeRadarAccounts(headers: Headers, input: unknown) {
  const session = await getRadarAdminSession(headers);
  if (!session) throw new RequestError("Only Admins can manage Radar accounts.", 403);

  const parsed = accountChange.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === "password") throw new RequestError(`Enter a password between ${radarPasswordMinLength} and ${radarPasswordMaxLength} characters.`);
    if (field === "email") throw new RequestError("Enter a valid email address.");
    if (field === "name") throw new RequestError("Enter a name of up to 120 characters.");
    throw new RequestError("Choose a valid account action.");
  }
  const change = parsed.data;
  const hash = "password" in change ? await (await getRadarAuth().$context).password.hash(change.password) : null;
  const database = getAccountDatabase();

  // Keep credentials, session revocation and the last-admin check in one SQLite transaction.
  database.exec("BEGIN IMMEDIATE");
  try {
    const stillAdmin = database.prepare(`
      SELECT 1 FROM session JOIN "user" ON "user".id = session.userId
      WHERE session.id = ? AND "user".role = 'admin' AND julianday(session.expiresAt) > julianday('now')
    `).get(session.session.id);
    if (!stillAdmin) throw new RequestError("Sign in as an Admin to manage Radar accounts.", 403);

    if (change.operation === "create") {
      const id = randomUUID();
      const now = new Date().toISOString();
      const inserted = database.prepare(`
        INSERT INTO "user" (id, name, email, emailVerified, role, createdAt, updatedAt)
        VALUES (?, ?, ?, 0, ?, ?, ?) ON CONFLICT(email) DO NOTHING
      `).run(id, change.name, change.email, change.role, now, now);
      if (!inserted.changes) throw new RequestError("An account already uses that email address.", 409);
      database.prepare(`
        INSERT INTO account (id, accountId, providerId, userId, password, createdAt, updatedAt)
        VALUES (?, ?, 'credential', ?, ?, ?, ?)
      `).run(randomUUID(), id, id, hash, now, now);
    } else if (change.operation === "set-password") {
      const changed = database.prepare(`
        UPDATE account SET password = ?, updatedAt = ? WHERE userId = ? AND providerId = 'credential'
      `).run(hash, new Date().toISOString(), change.id);
      if (!changed.changes) throw new RequestError("This account has no password sign-in.", 404);
      database.prepare("DELETE FROM session WHERE userId = ?").run(change.id);
    } else {
      const removed = database.prepare(`
        DELETE FROM "user" WHERE id = ? AND (
          role <> 'admin' OR EXISTS (SELECT 1 FROM "user" WHERE role = 'admin' AND id <> ?)
        )
      `).run(change.id, change.id);
      if (!removed.changes) {
        if (!database.prepare('SELECT 1 FROM "user" WHERE id = ?').get(change.id)) {
          throw new RequestError("This account has already been deleted.", 404);
        }
        throw new RequestError("Add another Admin before deleting the last Admin account.", 409);
      }
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }

  return { signInAgain: "id" in change && change.id === session.user.id };
}
