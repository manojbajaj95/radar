"use client";

import { domainTree, exclusive, groups, options, single, tagLabels, type Group, type Tags } from "@boldcap/domain/tags";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";

const domainParents = new Map(
  Object.entries(domainTree).flatMap(([parent, children]) => children.map((child) => [child, parent] as const)),
);

function change(values: string[], group: Group, value: string, editing: boolean) {
  if (editing && (single(group) || exclusive(value))) return [value];
  if (values.includes(value)) {
    return values.filter(
      (v) => v !== value && !(editing && value === "Previous founder" && v === "Previous exit"),
    );
  }
  if (editing && value === "Previous exit") return ["Previous founder", value];
  return [...values.filter((v) => !editing || !exclusive(v)), value];
}

export function TagPicker({
  value,
  onChange,
  automatic,
}: {
  value: Tags;
  onChange: (next: Tags) => void;
  automatic?: Tags;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const editing = automatic !== undefined;
  function update(group: Group, values?: string[]) {
    const next = { ...value };
    if (values && (values.length || editing)) next[group] = values;
    else delete next[group];
    onChange(next);
  }
  return (
    <div className="divide-y divide-border text-sm">
      {groups
        .filter((group) => editing || group !== "technical")
        .map((group) => {
          const selected = value[group] ?? automatic?.[group] ?? [];
          const visible =
            group === "domains"
              ? options[group].filter((v) =>
                  (v + " " + (domainParents.get(v) ?? "")).toLowerCase().includes(search.trim().toLowerCase()),
                )
              : options[group];
          return (
            <details key={group} className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded py-2 hover:text-primary focus-visible:outline-ring">
                <span className="w-28 sm:w-40 shrink-0 font-medium">{tagLabels[group]}</span>
                <span className="min-w-0 flex-1 break-words text-muted-foreground">
                  {selected.join(" · ") || (editing ? "—" : "Any")}
                  {editing && value[group] && " · Edited"}
                </span>
                <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden />
              </summary>
              {group === "domains" && (
                <input
                  type="search"
                  placeholder="Find a domain"
                  aria-label="Find a domain"
                  value={search}
                  className="my-2 min-h-11 w-full rounded-md border border-border bg-background px-3"
                  onChange={(e) => setSearch(e.target.value)}
                />
              )}
              <div className="grid max-h-64 gap-x-3 overflow-auto pb-2 sm:grid-cols-2">
                {!visible.length && (
                  <p role="status" className="py-2 text-muted-foreground">
                    No matching domains
                  </p>
                )}
                {visible.map((v) => {
                  const parent = group === "domains" ? domainParents.get(v) : undefined;
                  return (
                    <label
                      key={v}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1 hover:bg-muted"
                    >
                      <input
                        className="size-4 shrink-0 accent-primary"
                        type={editing && single(group) ? "radio" : "checkbox"}
                        name={id + group}
                        checked={selected.includes(v)}
                        onChange={() => update(group, change(selected, group, v, editing))}
                      />
                      <span>
                        {parent && <span className="block text-xs text-muted-foreground">{parent}</span>}
                        {v}
                      </span>
                    </label>
                  );
                })}
              </div>
              {editing && single(group) && group !== "technical" && selected.length > 0 && (
                <Button type="button" variant="link" className="mb-2 min-h-10" onClick={() => update(group, [])}>
                  Remove tag
                </Button>
              )}
              {value[group] && (
                <Button type="button" variant="link" className="mb-2 min-h-10" onClick={() => update(group)}>
                  {editing ? "Restore automatic tags" : "Clear selection"}
                </Button>
              )}
            </details>
          );
        })}
    </div>
  );
}

export function ProfileTags({ personId, automatic, saved }: { personId: string; automatic: Tags | null; saved: Tags }) {
  const [draft, setDraft] = useState(saved);
  const [current, setCurrent] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const tags = { ...automatic, ...current };
  async function save() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/people/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId, expected: current, overrides: draft }),
      });
      if (!r.ok) {
        setError(
          r.status === 409 ? "Tags changed. Reload this profile before editing." : "Could not save tags. Try again.",
        );
        return;
      }
      setCurrent(draft);
      setEditing(false);
      router.refresh();
    } catch {
      setError("Could not save tags. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mt-5 border-y border-border py-3 text-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Profile tags</h3>
        {!editing && (
          <Button variant="link" className="min-h-10" onClick={() => setEditing(true)}>
            Edit tags
          </Button>
        )}
      </div>
      {editing ? (
        <fieldset disabled={busy}>
          <TagPicker value={draft} onChange={setDraft} automatic={automatic ?? {}} />
          {error && <p role="alert">{error}</p>}
          <div className="mt-3 flex gap-2">
            <Button onClick={save}>{busy ? "Saving…" : "Save tags"}</Button>
            <Button
              variant="outline"
              onClick={() => {
                setDraft(current);
                setEditing(false);
                setError("");
              }}
            >
              Cancel
            </Button>
          </div>
        </fieldset>
      ) : (
        <>
          {!automatic && <p className="text-muted-foreground">Automatic tags pending</p>}
          {automatic && !Object.values(tags).some(values => values.length) && (
            <p className="text-muted-foreground">No tags assigned</p>
          )}
          <dl className="grid grid-cols-[7rem_1fr] sm:grid-cols-[10rem_1fr] gap-x-2 gap-y-1.5">
            {groups
              .filter((g) => tags[g]?.length)
              .map((g) => (
                <div key={g} className="contents">
                  <dt className="text-muted-foreground">{tagLabels[g]}</dt>
                  <dd>
                    {tags[g]
                      ?.map((v) => (g === "domains" && domainParents.has(v) ? domainParents.get(v) + " / " + v : v))
                      .join(" · ")}
                    {current[g] && <span className="text-xs text-muted-foreground"> · Edited</span>}
                  </dd>
                </div>
              ))}
          </dl>
        </>
      )}
    </section>
  );
}
