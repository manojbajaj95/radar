import type { InferUITools, UIMessage } from "ai";
import type { ScoutCandidate } from "@boldcap/scout";
import type { AssessmentView, Brief, CompanyCandidate, FounderSubject, Source } from "./review";
import type { chatTools } from "./server/chat-tools";

export type LegacyProfile = {
  founder: string | FounderSubject;
  company: string | CompanyCandidate | null;
  brief: Brief;
  sources: Source[];
};

type LegacyAssessment = LegacyProfile & Pick<AssessmentView, "token" | "preview">;

export type FounderChatMessage = UIMessage<unknown, { scout: ScoutCandidate }, InferUITools<ReturnType<typeof chatTools>["tools"]> & {
  researchFounder: {
    input: { focus?: string };
    output: { assessment: LegacyAssessment; error?: never } | { error: string; assessment?: never };
  };
}>;
