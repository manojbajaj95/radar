import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { resolve } from "node:path";

import { assertLocal, RequestError } from "@/lib/server/request";

export function radarDatabasePath() {
  return process.env.RADAR_DB_PATH || resolve(/* turbopackIgnore: true */ process.cwd(), "../../.local/radar.sqlite");
}

export async function assertLocalRadarPage() {
  try {
    assertLocal({ headers: await headers() }, "page");
  } catch (error) {
    if (error instanceof RequestError && error.status === 403) notFound();
    throw error;
  }
}
