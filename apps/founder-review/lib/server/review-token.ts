import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";

import { env, RequestError } from "./request";

function key() {
  return createHash("sha256").update("founder-review:v1:").update(env("REVIEW_SIGNING_SECRET")).digest();
}

export async function seal<T extends object>(value: T, email: string, kind: "approval" | "crm-approval") {
  return new EncryptJWT({ value }).setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(kind).setSubject(email).setIssuedAt().setExpirationTime("2h")
    .encrypt(key());
}

export async function open<T>(token: string, email: string, kind: "approval" | "crm-approval"): Promise<T> {
  const secret = key();
  try {
    const { payload } = await jwtDecrypt(token, secret, { audience: kind, subject: email, keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"] });
    if (!payload.value || typeof payload.value !== "object") throw new Error("Missing review");
    return payload.value as T;
  } catch {
    throw new RequestError("This review has expired or belongs to another session. Start a new review.", 409);
  }
}
