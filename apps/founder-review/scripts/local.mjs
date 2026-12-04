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
  if (mode !== "dev" && mode !== "start" && mode !== "add-user") {
    throw new Error("Choose dev, start, add-user, or scout-import.");
  }
  const production = mode !== "dev";
  const hostname = production ? process.env.FOUNDER_REVIEW_HOST || "127.0.0.1" : "127.0.0.1";
  const port = Number(process.env.FOUNDER_REVIEW_PORT ?? (production ? process.env.PORT : undefined) ?? 3001);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Set a valid FOUNDER_REVIEW_PORT.");
  const localOrigin = `http://127.0.0.1:${port}`;
  const railwayDomain = production ? process.env.RAILWAY_PUBLIC_DOMAIN?.trim() : undefined;
  const deploymentOrigin = railwayDomain ? `https://${railwayDomain}` : localOrigin;
  const publicUrl = new URL(process.env.FOUNDER_REVIEW_URL?.trim() || deploymentOrigin);
  if ((publicUrl.origin !== localOrigin && publicUrl.protocol !== "https:") ||
      publicUrl.username || publicUrl.password || publicUrl.pathname !== "/" || publicUrl.search || publicUrl.hash) {
    throw new Error("FOUNDER_REVIEW_URL must be an HTTPS origin or the local listening origin.");
  }

  process.env.FOUNDER_REVIEW_URL = publicUrl.origin;
  process.env.RADAR_DB_PATH = resolve(repoRoot, process.env.RADAR_DB_PATH || ".local/radar.sqlite");
  const { prepareAccounts } = await import("./accounts.ts");
  if (mode === "add-user") {
    const [, , , email, name] = process.argv;
    if (!email?.trim() || !name?.trim()) throw new Error('Usage: add-user <email> "<name>"');
    try {
      await prepareAccounts({ email: email.trim().toLowerCase(), name: name.trim() });
    } catch (error) {
      console.error(error instanceof Error ? error.message : "Could not create the Radar account.");
      process.exitCode = 1;
    }
  } else {
    await prepareAccounts();
    const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), mode, "--hostname", hostname, "--port", String(port)], {
      stdio: "inherit",
      env: {
        ...process.env,
        REVIEW_SIGNING_SECRET: process.env.REVIEW_SIGNING_SECRET || randomBytes(32).toString("base64url"),
      },
    });
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
    child.on("exit", (code) => { process.exitCode = code ?? 0; });
  }
}
