import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function researchInstructions() {
  const [main, skill] = await Promise.all([
    readFile(join(process.cwd(), "radar-agent.md"), "utf8"),
    readFile(join(process.cwd(), "skills", "founder-review", "SKILL.md"), "utf8"),
  ]);
  return `${main}\n\n${skill}`;
}
