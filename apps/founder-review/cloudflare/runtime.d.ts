declare module "cloudflare:workers" {
  export const env: {
    RADAR: import("@cloudflare/workers-types").D1Database;
  };
}
