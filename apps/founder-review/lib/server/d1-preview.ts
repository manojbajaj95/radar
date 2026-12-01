import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { radarMigrationFiles } from "@boldcap/ingestion/migration-files";
import { Miniflare } from "miniflare";

export async function openD1Preview(directory: string) {
  const runtime = new Miniflare({
    cf: false,
    modules: true,
    script: "export default {}",
    d1Databases: { RADAR: "radar-preview" },
    d1Persist: directory,
  });
  try {
    const db = await runtime.getD1Database("RADAR");
    await db.prepare("CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)").run();
    const { results } = await db.prepare("SELECT name FROM d1_migrations").all<{ name: string }>();
    const applied = new Set(results.map(({ name }) => name));

    for (const [name, file] of radarMigrationFiles) {
      if (applied.has(name)) continue;
      // The shared migrations contain plain DDL statements terminated by semicolons.
      const statements = readFileSync(fileURLToPath(file), "utf8").split(";").map((sql) => sql.trim()).filter(Boolean);
      await db.batch([
        ...statements.map((sql) => db.prepare(sql)),
        db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").bind(name),
      ]);
    }

    return { db, dispose: () => runtime.dispose() };
  } catch (error) {
    await runtime.dispose();
    throw error;
  }
}

let preview: ReturnType<typeof openD1Preview> | undefined;

export async function d1PreviewDatabase(directory: string) {
  preview ??= openD1Preview(directory).catch((error: unknown) => {
    preview = undefined;
    throw error;
  });
  return (await preview).db;
}
