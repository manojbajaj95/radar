import { openai } from "@ai-sdk/openai";

import { env } from "./request";

export function reviewModel() {
  env("OPENAI_API_KEY");
  const modelId = process.env.FOUNDER_REVIEW_MODEL?.trim() || "gpt-6-luna";
  return {
    model: openai.responses(modelId),
    providerOptions: {
      openai: { store: false, ...(modelId === "gpt-6-luna" ? { reasoningEffort: "none" } : {}) },
    },
  };
}
