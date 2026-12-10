import type { ProductFeedbackAction } from "@boldcap/domain/product-feedback";

export async function saveProductFeedback(action: ProductFeedbackAction) {
  const response = await fetch("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(data?.error ?? "Radar could not save the change. Try again.");
  }
}
