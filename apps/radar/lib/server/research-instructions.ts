import { readFile } from "node:fs/promises";
import { join } from "node:path";

const founderReviewSkillPath = () => join(process.cwd(), "skills", "founder-review", "SKILL.md");

export async function founderReviewSkill() {
  const raw = await readFile(founderReviewSkillPath(), "utf8");
  const frontmatter = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n*/);
  const meta = frontmatter?.[1] ?? "";
  const description = meta.match(/^description:\s*(.+)$/m)?.[1]?.trim();
  const body = (frontmatter ? raw.slice(frontmatter[0].length) : raw).trim();
  return { name: "Founder review", description, body };
}

export async function researchInstructions() {
  const [main, skill] = await Promise.all([
    readFile(join(process.cwd(), "radar-agent.md"), "utf8"),
    readFile(founderReviewSkillPath(), "utf8"),
  ]);
  return `${main}\n\n${skill}`;
}
