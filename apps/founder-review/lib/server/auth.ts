import { betterAuth } from "better-auth";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function openRadarAuth(provisioning = false) {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  const baseURL = process.env.FOUNDER_REVIEW_URL;
  const radarPath = process.env.RADAR_DB_PATH;
  if (!secret || secret.length < 32) throw new Error("Set BETTER_AUTH_SECRET to a random value of at least 32 characters.");
  if (!baseURL || !radarPath) throw new Error("Start Radar with scripts/local.mjs.");

  const directory = dirname(radarPath);
  mkdirSync(directory, { recursive: true });
  const database = new DatabaseSync(join(directory, "radar-auth.sqlite"), { timeout: 5000 });
  const auth = betterAuth({
    appName: "Boldcap Radar",
    baseURL,
    secret,
    database,
    emailAndPassword: {
      enabled: true,
      disableSignUp: !provisioning,
      autoSignIn: false,
      minPasswordLength: 12,
    },
    rateLimit: { enabled: true, storage: "database" },
  });
  return { auth, database };
}

let radarAuth: ReturnType<typeof openRadarAuth>["auth"] | undefined;

export function getRadarAuth() {
  return radarAuth ??= openRadarAuth().auth;
}

export function getRadarSession(headers: Headers) {
  return getRadarAuth().api.getSession({ headers, query: { disableRefresh: true } });
}
