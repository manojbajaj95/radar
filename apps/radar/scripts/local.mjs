import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

for (const url of [new URL("../.env.local", import.meta.url), new URL("../../../.env.local", import.meta.url)]) {
  const path = fileURLToPath(url);
  if (existsSync(path)) loadEnvFile(path);
}
const mode = process.argv[2];
const require = createRequire(import.meta.url);
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
if (mode !== "dev" && mode !== "start" && mode !== "add-user" && mode !== "promote-admin") {
  throw new Error("Choose dev, start, add-user, or promote-admin.");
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
if (mode === "add-user" || mode === "promote-admin") {
  const [, , , email, name] = process.argv;
  if (!email?.trim() || (mode === "add-user" && !name?.trim())) {
    throw new Error(mode === "add-user" ? 'Usage: add-user <email> "<name>"' : "Usage: promote-admin <email>");
  }
  const normalizedEmail = email.trim().toLowerCase();
  try {
    await prepareAccounts(mode === "add-user"
      ? { mode, email: normalizedEmail, name: name.trim() }
      : { mode, email: normalizedEmail });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Could not update the Radar account.");
    process.exitCode = 1;
  }
} else {
  await prepareAccounts();
  process.env.RADAR_SCOUT_SCHEDULE ??= production ? "1" : "0";
  const web = spawn(process.execPath, [require.resolve("next/dist/bin/next"), mode, "--hostname", hostname, "--port", String(port)], {
    stdio: "inherit",
    env: {
      ...process.env,
      RADAR_REVIEW_WORKER: "1",
      REVIEW_SIGNING_SECRET: process.env.REVIEW_SIGNING_SECRET || randomBytes(32).toString("base64url"),
    },
  });
  const worker = spawn(process.execPath, ["packages/ingestion/src/cli.ts", "scout-worker"], {
    cwd: repoRoot,
    stdio: "inherit",
  });

  let stopping = false;
  function stop(signal = "SIGTERM") {
    if (stopping) return;
    stopping = true;
    for (const child of [web, worker]) {
      if (child.exitCode === null && child.signalCode === null) child.kill(signal);
    }
  }
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => stop(signal));
  for (const [name, child] of [["Radar web", web], ["Scout worker", worker]]) {
    child.on("error", () => {
      console.error(name + " could not start.");
      process.exitCode = 1;
      stop();
    });
    child.on("exit", (code) => {
      if (stopping) return;
      console.error(name + " exited unexpectedly.");
      process.exitCode = code || 1;
      stop();
    });
  }
}
