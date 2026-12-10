"use client";

import { feedbackCommentLimit, feedbackStatuses, feedbackTypes, type FeedbackStatus, type ProductFeedback, type ProductFeedbackAction } from "@boldcap/domain/product-feedback";
import { Kanban, WillowDark, type CardListSlotProps, type KanbanCard, type KanbanInstanceApi } from "@svar-ui/react-kanban";
import { MessageSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-field";
import { Textarea } from "@/components/ui/textarea";
import { saveProductFeedback } from "@/lib/product-feedback-client";

import "@svar-ui/react-kanban/all.css";
import "./feedback-board.css";

const columns = Object.entries(feedbackStatuses).map(([id, label]) => ({ id, label, addCard: false }));
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

function FeedbackDate({ value }: { value: string }) {
  return <time dateTime={value}>{dateFormat.format(new Date(value))}</time>;
}

function CardContent({ card }: { card: KanbanCard }) {
  const item = card.item as ProductFeedback;
  return (
    <div className="min-w-0 space-y-2 p-3">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{feedbackTypes[item.type]}</span>
        <span className="inline-flex items-center gap-1 tabular-nums" aria-label={`${item.comments.length} comments`}>
          <MessageSquare aria-hidden="true" className="size-3.5" /> {item.comments.length}
        </span>
      </div>
      <p className="line-clamp-3 text-sm font-medium text-foreground [overflow-wrap:anywhere]">{item.description}</p>
      <p className="truncate text-xs text-muted-foreground">{item.authorName} · <FeedbackDate value={item.createdAt} /></p>
    </div>
  );
}

function EmptyColumn({ cards }: CardListSlotProps) {
  return cards.length === 0 ? <p className="px-3 py-3 text-sm text-muted-foreground">No feedback here.</p> : null;
}

export function FeedbackBoard({ items }: { items: ProductFeedback[] }) {
  const router = useRouter();
  const [type, setType] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [boardError, setBoardError] = useState("");
  const selected = items.find((item) => item.id === selectedId);
  const cards = useMemo(() => items.filter((item) => type === "all" || item.type === type).map((item) => ({
    id: item.id, label: item.description, column: item.status, item,
  })), [items, type]);

  function connectBoard(api: KanbanInstanceApi) {
    api.intercept("move-card", async ({ id, column }) => {
      const card = api.getCards().find((item) => item.id === id);
      if (!card || !column || !Object.hasOwn(feedbackStatuses, column) || card.column === column) return false;
      setBoardError("");
      try {
        await saveProductFeedback({ action: "move", id: String(id), status: column as FeedbackStatus, expectedStatus: card.column as FeedbackStatus });
      } catch (error) {
        setBoardError(error instanceof Error ? error.message : "Could not move the feedback.");
      } finally {
        router.refresh();
      }
      return false;
    });
  }

  return (
    <>
      <label className="mb-4 flex w-fit items-center gap-3 text-sm font-medium">
        Type
        <NativeSelect className="w-auto" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="all">All types</option>
          {Object.entries(feedbackTypes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </NativeSelect>
      </label>
      {boardError && <p role="alert" className="mb-4 text-sm text-destructive">{boardError}</p>}
      <div className="feedback-kanban">
        <WillowDark>
          <Kanban cards={cards} columns={columns} init={connectBoard} cardContent={CardContent} cardListEnd={EmptyColumn}
            render={{ columnScroll: false, fixedColumnWidth: false }}
            onSelectCard={({ id }) => setSelectedId(id === null ? null : String(id))} />
        </WillowDark>
      </div>
      {selected && <FeedbackDetails key={selected.id} item={selected} onClose={() => setSelectedId(null)} />}
    </>
  );
}

function FeedbackDetails({ item, onClose }: { item: ProductFeedback; onClose: () => void }) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(action: ProductFeedbackAction) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await saveProductFeedback(action);
      if (action.action === "comment") setComment("");
      if (action.action === "delete") onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save the change.");
    } finally {
      router.refresh();
      setSaving(false);
    }
  }

  function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save({ action: "comment", id: item.id, body: comment });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent closeLabel="Close feedback details" className="radar-dialog p-5 sm:p-6">
        <DialogTitle className="pr-10 font-heading text-2xl">{feedbackTypes[item.type]}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">{item.authorName} · <FeedbackDate value={item.createdAt} /></DialogDescription>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{item.description}</p>
        <label className="mt-5 flex w-fit items-center gap-3 text-sm font-medium">
          Status
          <NativeSelect className="w-auto" value={item.status} disabled={saving || confirmDelete} onChange={(event) => {
            void save({ action: "move", id: item.id, status: event.target.value as FeedbackStatus, expectedStatus: item.status });
          }}>
            {columns.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </NativeSelect>
        </label>
        <section className="mt-6 border-t border-border pt-4" aria-labelledby="feedback-comments">
          <h3 id="feedback-comments" className="text-sm font-semibold">Comments ({item.comments.length})</h3>
          <ul className="divide-y divide-border">
            {item.comments.map((entry) => (
              <li key={entry.id} className="py-3 text-sm">
                <p className="mb-1 text-xs text-muted-foreground">{entry.authorName} · <FeedbackDate value={entry.createdAt} /></p>
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{entry.body}</p>
              </li>
            ))}
          </ul>
          <form className="mt-3 grid gap-2" onSubmit={submitComment}>
            <Textarea aria-label="Comment" placeholder="Add a comment…" value={comment} onChange={(event) => setComment(event.target.value)} required maxLength={feedbackCommentLimit} disabled={saving || confirmDelete} />
            <Button type="submit" disabled={saving || confirmDelete || !comment.trim()} className="h-11 justify-self-end px-3">Post comment</Button>
          </form>
        </section>
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
        <div className="mt-5 border-t border-border pt-4">
          {confirmDelete ? (
            <div role="group" aria-label="Confirm feedback deletion" className="flex flex-wrap items-center gap-2">
              <p className="w-full text-sm">Remove this feedback and its comments from the board?</p>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setConfirmDelete(false)} className="h-11">Cancel</Button>
              <Button type="button" variant="destructive" disabled={saving} onClick={() => void save({ action: "delete", id: item.id })} className="h-11">Confirm delete</Button>
            </div>
          ) : <Button type="button" variant="destructive" disabled={saving} onClick={() => setConfirmDelete(true)} className="h-11">Delete feedback</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
