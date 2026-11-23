import { z } from "zod";

import { applyApproval, type Approval } from "@/lib/server/approval";
import { crmResponse, founderPage, founderRecord } from "@/lib/server/crm-founders";
import { assertLocal, failure, readJson } from "@/lib/server/request";
import { open } from "@/lib/server/review-token";
import { listPeople } from "@/lib/server/twenty";
import { workspace } from "@/lib/server/twenty-cli";

export const runtime = "nodejs";
export const maxDuration = 120;

const maxTokenLength = 750_000;
const createInput = z.strictObject({ token: z.string().min(1).max(maxTokenLength) });

export async function GET(request: Request) {
  try {
    assertLocal(request, true);
    const { limit, cursor } = founderPage(request);
    const page = await listPeople(limit, cursor);
    return crmResponse({ items: page.items.map((person) => founderRecord(person)), nextCursor: page.nextCursor });
  } catch (error) {
    return failure(error, "Twenty could not list founders.");
  }
}

export async function POST(request: Request) {
  try {
    assertLocal(request);
    const { token } = createInput.parse(await readJson(request, maxTokenLength + 100));
    const actor = await workspace();
    const proposal = await open<Approval>(token, actor.email, "crm-approval");
    const saved = await applyApproval(proposal, actor);
    return crmResponse({ ...saved, profile: proposal.profile });
  } catch (error) {
    return failure(error, "Twenty could not finish saving. Retry the same approval to complete any remaining updates.");
  }
}
