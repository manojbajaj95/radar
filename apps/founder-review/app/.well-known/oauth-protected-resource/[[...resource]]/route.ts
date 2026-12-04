import { getRadarAuth } from "@/lib/server/auth";

export function GET(request: Request) {
  return getRadarAuth().handler(request);
}

export const HEAD = GET;
