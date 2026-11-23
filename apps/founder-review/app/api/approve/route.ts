import { z } from "zod";

import { actions } from "@/lib/review";
import { applyLegacyApproval, type LegacyApproval } from "@/lib/server/approval";
import { assertLocal, failure, readJson } from "@/lib/server/request";
import { workspace } from "@/lib/server/twenty-cli";
import { open } from "@/lib/server/review-token";

export const runtime = "nodejs";
export const maxDuration = 120;

const approvalInput = z.object({
  token: z.string().max(100_000),
  decision: z.enum(actions),
  rationale: z.string().trim().min(1).max(2000),
});

export async function POST(request: Request) {
  try {
    assertLocal(request);
    const actor = await workspace();
    const { token, decision, rationale } = approvalInput.parse(await readJson(request));
    const proposal = await open<LegacyApproval>(token, actor.email, "approval");
    return Response.json(await applyLegacyApproval(proposal, actor, decision, rationale));
  } catch (error) {
    return failure(error, "Twenty could not finish saving. Retry the same approval to complete any remaining updates.");
  }
}
