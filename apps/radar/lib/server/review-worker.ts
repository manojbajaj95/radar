import { claimReview, finishUnresolvedReview } from "@boldcap/ingestion/review-batches";
import { runProfileResearch } from "./profile-research-run";
import { reviewSettings } from "./review-settings";

export function startReviewWorker() {
  const path = process.env.RADAR_DB_PATH;
  const { enabled, daily, concurrency } = reviewSettings();
  if (!path || !enabled) return;

  async function poll(database: string) {
    try {
      const job = claimReview(database, daily, concurrency);
      if (job) {
        try {
          await runProfileResearch(database, {
            personId: job.personId, reviewId: job.reviewId, batchLease: job.lease,
            text: "Review only the attached existing Person. Do not create a Person. Follow the founder-review skill and cite public evidence for the recommendation. If identity is unclear, ask for clarification.",
          }, new AbortController().signal);
        } catch {
          // Provider errors and requests for clarification require manual retry.
        } finally {
          finishUnresolvedReview(database, job);
        }
      }
    } catch {
      console.error("Could not process the Radar review queue. Retrying shortly.");
    } finally {
      setTimeout(() => void poll(database), 5000).unref();
    }
  }
  for (let i = 0; i < concurrency; i++) void poll(path);
}
