import { getMigrations } from "better-auth/db/migration";
import { stdin, stdout } from "node:process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { openRadarAuth } from "../lib/server/auth.ts";

export async function prepareAccounts(account?: { email: string; name: string }) {
  const { auth, database } = openRadarAuth(Boolean(account));
  try {
    database.exec("PRAGMA journal_mode = WAL");
    const { runMigrations } = await getMigrations(auth.options);
    await runMigrations();
    if (account) {
      const password = await readPassword();
      const { user } = await auth.api.signUpEmail({ body: { ...account, password } });
      const { internalAdapter } = await auth.$context;
      if (!await internalAdapter.findUserById(user.id)) throw new Error("An account already exists for this email.");
      console.log("Radar account created.");
    }
  } finally {
    database.close();
  }
}

async function readPassword() {
  if (!stdin.isTTY) return readFileSync(0, "utf8").replace(/\r?\n$/, "");

  const hiddenOutput = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const input = createInterface({ input: stdin, output: hiddenOutput, terminal: true, historySize: 0 });
  input.once("SIGINT", () => input.close());
  const prompt = async (label: string) => {
    stdout.write(label);
    try {
      return await input.question("");
    } finally {
      stdout.write("\n");
    }
  };
  try {
    const password = await prompt("Password: ");
    if (password !== await prompt("Confirm password: ")) throw new Error("Passwords do not match.");
    return password;
  } finally {
    input.close();
  }
}
