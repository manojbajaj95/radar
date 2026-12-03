import { env } from "cloudflare:workers";

export function radarD1() {
  return Promise.resolve(env.RADAR);
}
