import { createOpenRouter } from "@openrouter/ai-sdk-provider";

import { env } from "./request";

export function reviewModel() {
  const configured = process.env.FOUNDER_REVIEW_MODEL?.trim() || "google/gemini-4-neon";
  const modelId = configured.includes("/") ? configured : `openai/${configured}`;
  const apiKey = process.env.OPENROUTER_KEY?.trim() || env("OPENROUTER_API_KEY");
  const openrouter = createOpenRouter({ apiKey });

  return {
    model: openrouter.chat(modelId, { parallelToolCalls: false }),
    providerOptions: { openrouter: { reasoning: { effort: "high" } } },
  };
}
