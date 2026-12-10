import type { ProductFeedback, ProductFeedbackAction, ProductFeedbackComment } from "@boldcap/domain/product-feedback";
import { randomUUID } from "node:crypto";
import { readRadarDatabase, writeRadarDatabase } from "./database.ts";

export function listProductFeedback(path: string): ProductFeedback[] {
  return readRadarDatabase(path, (db, version) => {
    if (version < 16) return [];
    const items = db.prepare(`
      SELECT id, type, description, status, author_name AS authorName, created_at AS createdAt
      FROM product_feedback WHERE deleted_at IS NULL ORDER BY created_at DESC, id
    `).all() as Omit<ProductFeedback, "comments">[];
    const comments = db.prepare(`
      SELECT c.id, c.feedback_id AS feedbackId, c.body, c.author_name AS authorName, c.created_at AS createdAt
      FROM product_feedback_comments c JOIN product_feedback f ON f.id = c.feedback_id
      WHERE f.deleted_at IS NULL ORDER BY c.feedback_id, c.created_at, c.id
    `).all() as (ProductFeedbackComment & { feedbackId: string })[];
    const byFeedback = new Map(items.map((item) => [item.id, { ...item, comments: [] as ProductFeedbackComment[] }]));
    for (const { feedbackId, ...comment } of comments) byFeedback.get(feedbackId)?.comments.push(comment);
    return Array.from(byFeedback.values());
  }) ?? [];
}

export function updateProductFeedback(path: string, action: ProductFeedbackAction, actor: { id: string; name: string }) {
  return writeRadarDatabase(path, (db) => {
    const now = new Date().toISOString();
    if (action.action === "submit") {
      db.prepare(`INSERT INTO product_feedback (id, type, description, author_id, author_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`)
        .run(randomUUID(), action.type, action.description, actor.id, actor.name, now);
      return "saved";
    }

    const item = db.prepare("SELECT status, deleted_at FROM product_feedback WHERE id = ?").get(action.id);
    if (!item) return "missing";
    if (item.deleted_at) return action.action === "delete" ? "saved" : "missing";

    switch (action.action) {
      case "comment":
        db.prepare(`INSERT INTO product_feedback_comments (id, feedback_id, body, author_id, author_name, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`)
          .run(randomUUID(), action.id, action.body, actor.id, actor.name, now);
        break;
      case "move":
        if (item.status === action.status) return "saved";
        if (item.status !== action.expectedStatus) return "conflict";
        db.prepare("UPDATE product_feedback SET status = ? WHERE id = ?").run(action.status, action.id);
        break;
      case "delete":
        db.prepare("UPDATE product_feedback SET deleted_at = ?, deleted_by = ? WHERE id = ?").run(now, actor.id, action.id);
        break;
    }

    return "saved";
  });
}
