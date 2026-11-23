import { execFile } from "node:child_process";

import { env, RequestError } from "./request.ts";

const remote = process.env.FOUNDER_REVIEW_TWENTY_REMOTE || "boldcap";

function cli<T>(args: string[], input?: object): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [env("TWENTY_CLI_ENTRY"), ...args, "--remote", remote, "--no-input", "--json"],
      { timeout: 20_000, maxBuffer: 2_000_000 }, (error, stdout) => {
        try {
          const result = JSON.parse(stdout) as { ok: boolean; data?: T };
          if (error || !result.ok || !result.data) throw new Error("Twenty command failed");
          resolve(result.data);
        } catch {
          reject(new RequestError(`Twenty could not complete the request. Check the ${remote} CLI connection and workspace permissions.`, 502));
        }
      });
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input === undefined ? undefined : JSON.stringify(input));
  });
}

export function twenty<T>(query: string, variables: Record<string, unknown> = {}) {
  return cli<T>(["api", "graphql", "--query", query, "--variables", "-"], variables);
}

export async function personStatusDefaultsToNew() {
  type Field = { defaultValue?: unknown };
  const metadata = await cli<Field & { field?: Field }>(["metadata", "field", "describe", "person", "investmentStatus"]);
  return ["NEW", "'NEW'"].includes(String((metadata.field ?? metadata).defaultValue));
}

export async function workspace() {
  const info = await cli<{ apiUrl: string; email?: string; credentials: string }>(["auth", "status"]);
  if (!info.email) throw new RequestError(`Sign in to the ${remote} Twenty remote in the CLI with your workspace account.`, 503);
  return { origin: new URL(info.apiUrl).origin, email: info.email.toLowerCase() };
}
