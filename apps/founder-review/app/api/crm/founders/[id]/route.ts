import { z } from "zod";

import { crmResponse, founderRecord } from "@/lib/server/crm-founders";
import { assertLocal, failure, RequestError } from "@/lib/server/request";
import { getRecord, listPersonNotes } from "@/lib/server/twenty";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertLocal(request, true);
    const id = z.uuid().parse((await context.params).id);
    const person = await getRecord("person", id);
    if (!person) throw new RequestError("Founder record was not found in Twenty.", 404);
    return crmResponse(founderRecord(person, await listPersonNotes(id)));
  } catch (error) {
    return failure(error, "Twenty could not read the founder record.");
  }
}
