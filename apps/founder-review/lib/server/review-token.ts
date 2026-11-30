import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";

import { env, RequestError } from "./request";

function key() {
  return createHash("sha256").update("founder-review:v1:").update(env("REVIEW_SIGNING_SECRET")).digest();
}

type ApprovalKind = "approval" | "crm-approval" | "radar-review" | "enrichment" | "review-evidence";

export async function seal<T extends object>(value: T, subject: string, kind: ApprovalKind) {
  return new EncryptJWT({ value }).setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(kind).setSubject(subject).setIssuedAt().setExpirationTime("2h")
    .encrypt(key());
}

export async function open<T>(token: string, subject: string, kind: ApprovalKind): Promise<T> {
  const secret = key();
  try {
    const { payload } = await jwtDecrypt(token, secret, { audience: kind, subject, keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"] });
    if (!payload.value || typeof payload.value !== "object") throw new Error("Missing review");
    return payload.value as T;
  } catch {
    throw new RequestError("This review has expired or belongs to another session. Start a new review.", 409);
  }
}
