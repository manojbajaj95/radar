"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { githubOrigin, hackerNewsLinks, hackerNewsUrl, isHackerNews, isTrendshift, scoutCandidateSchema, trendingUrl, trendshiftRepositoryUrl, trendshiftTopicsUrl, type ScoutCandidate } from "@boldcap/scout";

const sources = {
  "hacker-news": { label: "Hacker News", url: hackerNewsUrl },
  trendshift: { label: "Trendshift", url: trendshiftTopicsUrl },
  "github-trending": { label: "GitHub Trending", url: trendingUrl },
} as const;

const link = "underline underline-offset-2";
const trendshiftTopics = ["llm-inference", "ai-infrastructure"];

function candidateCard(candidate: ScoutCandidate) {
  if (isHackerNews(candidate)) {
    const { threadUrl, profileUrl } = hackerNewsLinks(candidate);
    return {
      id: candidate.storyId,
      label: candidate.title,
      details: <>
        <a className={`font-medium ${link}`} href={threadUrl} target="_blank" rel="noreferrer">{candidate.title}</a>
        <p className="text-sm text-[#53614f]">
          Submitted by <a className={link} href={profileUrl} target="_blank" rel="noreferrer">@{candidate.author}</a> · <a className={link} href={candidate.projectUrl} target="_blank" rel="noreferrer">Project</a>
        </p>
        <p className="mt-1 text-xs text-[#53614f]">{candidate.postedAt.slice(0, 10)} UTC · {candidate.points} points · {candidate.comments} comments</p>
      </>,
    };
  }
  if (isTrendshift(candidate)) {
    return {
      id: candidate.repositoryId,
      label: candidate.repository,
      details: <>
        <a className={`font-medium ${link}`} href={`${githubOrigin}/${candidate.repository}`} target="_blank" rel="noreferrer">{candidate.repository}</a>
        <p className="text-sm text-[#53614f]"><a className={link} href={trendshiftRepositoryUrl(candidate)} target="_blank" rel="noreferrer">Trendshift</a> · {candidate.topic} · Checked {candidate.observedAt.slice(0, 10)} UTC</p>
      </>,
    };
  }
  return {
    id: candidate.login,
    label: `@${candidate.login}`,
    details: <>
      <a className={`font-medium ${link}`} href={`${githubOrigin}/${candidate.login}`} target="_blank" rel="noreferrer">@{candidate.login}</a>
      <p className="text-sm text-[#53614f]">Listed under “Built by” for <a className={link} href={`${githubOrigin}/${candidate.repository}`} target="_blank" rel="noreferrer">{candidate.repository}</a></p>
      <p className="mt-1 text-xs text-[#53614f]">{candidate.starsToday.toLocaleString("en-US")} stars today · Checked {candidate.observedAt.slice(0, 10)} UTC</p>
      {candidate.historyFrom && <p className="mt-1 text-xs text-[#53614f]">First recorded Daily Trending appearance · History checked since {candidate.historyFrom}</p>}
    </>,
  };
}

export function Scout({ disabled, onReview }: { disabled: boolean; onReview: (candidate: ScoutCandidate) => void }) {
  const [source, setSource] = useState<keyof typeof sources>("hacker-news");
  const [topic, setTopic] = useState(trendshiftTopics[0]);
  const [candidates, setCandidates] = useState<ScoutCandidate[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const current = sources[source];

  function changeTopic(value: string) {
    setTopic(value);
    setCandidates(null);
    setError("");
  }

  async function load(event: FormEvent) {
    event.preventDefault();
    if (loading || disabled) return;
    setLoading(true);
    setError("");
    setCandidates(null);
    try {
      const params = new URLSearchParams({ source });
      if (source === "trendshift") params.set("topic", topic.trim());
      const response = await fetch(`/api/scout?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Could not load ${current.label}.`);
      setCandidates(scoutCandidateSchema.array().parse(data.candidates));
    } catch (error) {
      setError(error instanceof SyntaxError ? `Could not load ${current.label}.` : error instanceof Error ? error.message : `Could not load ${current.label}.`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="scout-title" className="space-y-3 rounded-2xl border border-[#dfe4db] bg-white p-4">
      <h2 id="scout-title" className="font-semibold">Scout</h2>
      <form onSubmit={load} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">
          Source
          <select className="h-8 rounded-md border bg-white px-2" value={source} disabled={loading || disabled} onChange={(event) => {
            setSource(event.target.value as keyof typeof sources);
            setCandidates(null);
            setError("");
          }}>
            {Object.entries(sources).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {source === "trendshift" && <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">
          Topic slug
          <input className="h-8 rounded-md border bg-white px-2" placeholder="e.g. llm-inference" pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*" maxLength={80} required value={topic} disabled={loading || disabled} onChange={(event) => changeTopic(event.target.value)} />
        </label>}
        <Button type="submit" variant="outline" disabled={loading || disabled}>{loading ? "Loading…" : "Find projects"}</Button>
      </form>
      {source === "trendshift" && <div className="flex flex-wrap gap-2" role="group" aria-label="Trendshift topic presets">
        {trendshiftTopics.map((preset) => <Button key={preset} type="button" variant={topic === preset ? "secondary" : "outline"} aria-pressed={topic === preset} disabled={loading || disabled} onClick={() => changeTopic(preset)}>{preset}</Button>)}
      </div>}
      <p className="text-xs text-[#53614f]">
        <a className={link} href={current.url} target="_blank" rel="noreferrer">{current.label}</a>
        {source === "hacker-news" && " · Launch HN this week and Show HN in the past 24 hours"}
      </p>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {candidates?.length === 0 && <p role="status" className="text-sm text-[#53614f]">{source === "hacker-news" ? "No recent Launch HN or Show HN projects with a link were found." : source === "trendshift" ? "No repositories were found for this Trendshift topic." : "No first-time Trending profiles met the contributor and history checks today."}</p>}
      {Boolean(candidates?.length) && <ul className="divide-y divide-[#e5e9e0] border-t border-[#e5e9e0]">
        {candidates?.map((candidate) => {
          const { id, label, details } = candidateCard(candidate);
          return <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
            <div className="min-w-0 break-words">{details}</div>
            <Button type="button" variant="outline" disabled={disabled} aria-label={`Review ${label}`} onClick={() => onReview(candidate)}>Review profile</Button>
          </li>;
        })}
      </ul>}
    </section>
  );
}
