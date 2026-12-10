import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function researchInstructions(mode: "founder-review" | "discussion") {
  const main = await readFile(join(process.cwd(), "radar-agent.md"), "utf8");
  if (mode === "discussion") return main;

  const skill = await readFile(join(process.cwd(), "skills", "founder-review", "SKILL.md"), "utf8");
  return `${main}\n\n${skill}`;
}
