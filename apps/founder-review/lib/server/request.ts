import { ZodError } from "zod";

export class RequestError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function env(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new RequestError(`Set ${name} in the server environment.`, 503);
  return value;
}

export function assertLocal(request: { headers: Pick<Headers, "get"> }, allowRead = false) {
  if (allowRead && process.env.RADAR_HOSTED_READ_ONLY === "true") return;
  const url = new URL(env("FOUNDER_REVIEW_URL"));
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const sameOrigin = origin === url.origin;
  const directRead = allowRead && !origin && (!site || site === "same-origin" || site === "none");
  if (request.headers.get("host") !== url.host || (!sameOrigin && !directRead)) {
    throw new RequestError("Open Radar at its configured address.", 403);
  }
}

export async function readJson(request: Request, maxLength = 200_000) {
  if (Number(request.headers.get("content-length")) > maxLength) throw new RequestError("This request exceeds the review size limit.", 413);
  const body = await request.text();
  if (body.length > maxLength) throw new RequestError("This request exceeds the review size limit.", 413);
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new RequestError("Submit a valid review request.");
  }
}

export function failure(error: unknown, fallback: string) {
  if (error instanceof RequestError) return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof ZodError) return Response.json({ error: "The review request is incomplete or invalid." }, { status: 400 });
  return Response.json({ error: fallback }, { status: 502 });
}
