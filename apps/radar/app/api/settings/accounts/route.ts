import { changeRadarAccounts } from "@/lib/server/radar-accounts";
import { assertLocal, failure, readJson } from "@/lib/server/request";

export async function POST(request: Request) {
  try {
    assertLocal(request);
    return Response.json(await changeRadarAccounts(request.headers, await readJson(request)));
  } catch (error) {
    return failure(error, "Radar could not save the account change. Try again.");
  }
}
