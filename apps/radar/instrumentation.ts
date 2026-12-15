export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.RADAR_REVIEW_WORKER === "1") {
    const { startReviewWorker } = await import("./lib/server/review-worker");
    startReviewWorker();
  }
}
