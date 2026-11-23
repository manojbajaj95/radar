import { z } from "zod";

import { crmResponse, founderPage, founderRecord } from "@/lib/server/crm-founders";
import { assertLocal, failure } from "@/lib/server/request";
import { searchPeople } from "@/lib/server/twenty";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    assertLocal(request, true);
    const { params, limit, cursor } = founderPage(request);
    const query = z.string().trim().min(2).max(400).parse(params.get("q"));
    const page = await searchPeople(query, limit, cursor);
    return crmResponse({ items: page.items.map((person) => founderRecord(person)), nextCursor: page.nextCursor });
  } catch (error) {
    return failure(error, "Twenty could not search founders.");
  }
}
