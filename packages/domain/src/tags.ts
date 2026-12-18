import { z } from "zod";

export const domainTree: Record<string, string[]> = {
  "Model research": [
    "Architectures",
    "Reasoning",
    "Multimodal models",
    "Long context",
    "Continual learning",
    "World models",
    "Interpretability",
  ],
  Training: [
    "Pre-training",
    "Post-training",
    "Reinforcement learning",
    "Distributed training",
    "Synthetic data",
    "Training efficiency",
  ],
  Inference: [
    "Model serving",
    "Inference optimization",
    "Quantization",
    "Speculative decoding",
    "KV cache",
    "On-device inference",
  ],
  "AI infrastructure": [
    "GPU orchestration",
    "Compilers",
    "GPU kernels",
    "Distributed systems",
    "Networking",
    "Storage",
    "Observability",
  ],
  "Physical AI": [
    "Humanoids",
    "Robotic manipulation",
    "Robot learning",
    "Autonomous vehicles",
    "Drones",
    "Simulation",
    "Embodied intelligence",
  ],
  "AI agents": [
    "Computer use",
    "Browser agents",
    "Coding agents",
    "Multi-agent systems",
    "Planning",
    "Agent memory",
    "Tool use",
  ],
  "Applied AI": [
    "Enterprise automation",
    "Customer support",
    "Sales",
    "Legal",
    "Finance",
    "Healthcare",
    "Education",
    "Industrial AI",
  ],
  "Data infrastructure": ["Data pipelines", "Databases", "Vector search", "Retrieval", "Data quality", "Annotation"],
  "AI evaluation & safety": ["Evals", "Benchmarks", "Alignment", "Robustness", "AI security", "Guardrails"],
  "Voice & audio": ["Speech recognition", "Speech synthesis", "Conversational voice", "Audio generation"],
  "Vision & video": [
    "Computer vision",
    "Image generation",
    "Video generation",
    "3D generation",
    "Spatial intelligence",
  ],
  "AI hardware": ["Accelerators", "Semiconductors", "Chip design", "Photonics", "Edge hardware"],
  "Scientific AI": ["Drug discovery", "Computational biology", "Materials science", "Physics", "Chemistry"],
  "Developer tools": [
    "Code generation",
    "Software testing",
    "Debugging",
    "Developer productivity",
    "Software infrastructure",
  ],
  Cybersecurity: ["Application security", "Cloud security", "Identity security", "Threat detection"],
  "Deep tech": ["Space", "Quantum computing", "Energy", "Climate", "Advanced manufacturing"],
};

export const tagLabels = {
  geography: "Geography",
  education: "Education",
  experience: "Experience",
  founder: "Founder history",
  career: "Career stage",
  technical: "Technical background",
  origin: "Indian origin",
  domains: "Domain",
};
export type Group = keyof typeof tagLabels;
export const groups = Object.keys(tagLabels) as Group[];
export const options: Record<Group, string[]> = {
  geography: ["India", "US", "Others"],
  education: ["Tier 1", "Other"],
  experience: ["Big Tech", "Early-stage startup", "Research lab", "Quant firm", "None of these"],
  founder: ["Previous founder", "Previous exit"],
  career: [
    "Student",
    "PhD / Postdoc",
    "Early career",
    "Mid career",
    "Senior IC",
    "Engineering / Research leader",
    "Executive",
    "Founder",
  ],
  technical: ["Technical", "Non-technical"],
  origin: ["Indian", "Other"],
  domains: [...Object.entries(domainTree).flatMap(([parent, children]) => [parent, ...children]), "Other"],
};
export const single = (group: Group) => ["geography", "education", "career", "technical", "origin"].includes(group);
export const required = (group: Group) => ["technical", "origin"].includes(group);
export const exclusive = (value: string) => ["Other", "None of these"].includes(value);
const tagsSchema = z
  .partialRecord(z.enum(groups), z.array(z.string()).max(150))
  .refine((tags) => groups.every((g) => tags[g]?.every((v) => options[g].includes(v)) ?? true));
export type Tags = z.infer<typeof tagsSchema>;
export const filterSchema = tagsSchema.refine((tags) =>
  groups.every((g) => (!tags[g] || tags[g].length > 0) && (!required(g) || (tags[g]?.length ?? 0) <= 1)),
);
export const decisionsSchema = tagsSchema.refine(
  (tags) =>
    groups.every((g) => {
      const values = tags[g];
      if (!values) return true;
      if (required(g)) return values.length === 1;
      return values.length < 2 || (!single(g) && !values.some(exclusive) && new Set(values).size === values.length);
    }) &&
    (!tags.founder?.includes("Previous exit") || tags.founder.includes("Previous founder")),
);

export function expandDomains(values: string[]) {
  return [...new Set(values.flatMap((value) => [value, ...(domainTree[value] ?? [])]))];
}
