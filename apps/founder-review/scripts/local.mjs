import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

for (const url of [new URL("../.env.local", import.meta.url), new URL("../../../.env.local", import.meta.url)]) {
  const path = fileURLToPath(url);
  if (existsSync(path)) loadEnvFile(path);
}
const mode = process.argv[2];
const require = createRequire(import.meta.url);
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
if (mode === "scout-import") {
  process.env.TWENTY_CLI_ENTRY ||= fileURLToPath(new URL("./dist/cli.cjs", pathToFileURL(require.resolve("twenty/package.json"))));
  const { runScoutImport } = await import("./scout-import.ts");
  await runScoutImport(process.argv.slice(3));
} else {
  if (mode !== "dev" && mode !== "start") throw new Error("Choose dev, start, or scout-import.");
  const port = Number(process.env.FOUNDER_REVIEW_PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Set a valid FOUNDER_REVIEW_PORT.");

  const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), mode, "--hostname", "127.0.0.1", "--port", String(port)], {
    stdio: "inherit",
    env: {
      ...process.env,
      FOUNDER_REVIEW_URL: `http://127.0.0.1:${port}`,
      REVIEW_SIGNING_SECRET: process.env.REVIEW_SIGNING_SECRET || randomBytes(32).toString("base64url"),
      RADAR_DB_PATH: resolve(repoRoot, process.env.RADAR_DB_PATH || ".local/radar.sqlite"),
    },
  });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => { process.exitCode = code ?? 0; });
}
