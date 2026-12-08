import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";

import { env } from "./request";

export function reviewModel() {
  if (process.env.FOUNDER_REVIEW_PROVIDER?.trim() === "subq") {
    const subq = createOpenAICompatible({
      name: "subq",
      baseURL: "https://api.subq.ai/v1",
      apiKey: env("SUBQ_API_KEY"),
      supportsStructuredOutputs: true,
    });

    return {
      model: subq.chatModel("subq-savant-1.4"),
      providerOptions: undefined,
      initialSearchToolChoice: "auto" as const,
      separateStructuredOutput: true,
    };
  }

  const configured = process.env.FOUNDER_REVIEW_MODEL?.trim() || "google/gemini-4-neon";
  const modelId = configured.includes("/") ? configured : `openai/${configured}`;
  const apiKey = process.env.OPENROUTER_KEY?.trim() || env("OPENROUTER_API_KEY");
  const openrouter = createOpenRouter({ apiKey });

  return {
    model: openrouter.chat(modelId, { parallelToolCalls: false }),
    providerOptions: { openrouter: { reasoning: { effort: "high" } } },
    initialSearchToolChoice: "required" as const,
    separateStructuredOutput: false,
  };
}
