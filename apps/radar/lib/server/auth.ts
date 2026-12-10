import { mcp } from "@better-auth/mcp";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const radarMcpScope = "radar:mcp";
export const radarPasswordMinLength = 12;
export const radarPasswordMaxLength = 128;

export function openRadarAuthDatabase() {
  const radarPath = process.env.RADAR_DB_PATH;
  if (!radarPath) throw new Error("Start Radar with scripts/local.mjs.");

  const directory = dirname(radarPath);
  mkdirSync(directory, { recursive: true });
  return new DatabaseSync(join(directory, "radar-auth.sqlite"), { timeout: 5000, enableForeignKeyConstraints: true });
}

export function openRadarAuth(provisioning = false) {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  const baseURL = process.env.FOUNDER_REVIEW_URL;
  if (!secret || secret.length < 32) throw new Error("Set BETTER_AUTH_SECRET to a random value of at least 32 characters.");
  if (!baseURL) throw new Error("Start Radar with scripts/local.mjs.");

  const database = openRadarAuthDatabase();
  const auth = betterAuth({
    appName: "Boldcap Radar",
    baseURL,
    secret,
    database,
    plugins: [
      jwt({ jwt: { issuer: baseURL }, disableSettingJwtHeader: true }),
      mcp({
        resource: new URL("/api/mcp", baseURL).href,
        loginPage: "/sign-in",
        consentPage: "/mcp/authorize",
        scopes: [radarMcpScope, "offline_access"],
        grantTypes: ["authorization_code", "refresh_token"],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
      }),
    ],
    emailAndPassword: {
      enabled: true,
      disableSignUp: !provisioning,
      autoSignIn: false,
      minPasswordLength: radarPasswordMinLength,
      maxPasswordLength: radarPasswordMaxLength,
    },
    user: { additionalFields: { role: { type: "string", defaultValue: "user", input: false } } },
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

export async function getRadarOAuthQuery(searchParams: Record<string, string | string[] | undefined>) {
  if (!searchParams.sig) return undefined;
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(searchParams)) {
    for (const entry of typeof value === "string" ? [value] : value ?? []) {
      params.append(name, entry);
    }
  }
  const { secret } = await getRadarAuth().$context;
  return await verifyOAuthQueryParams(params.toString(), secret) ? params : undefined;
}
