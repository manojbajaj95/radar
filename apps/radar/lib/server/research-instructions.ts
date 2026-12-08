import { readFile } from "node:fs/promises";
import { join } from "node:path";

export function researchInstructions() {
  return readFile(join(process.cwd(), "founder-research.md"), "utf8");
}
