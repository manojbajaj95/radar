"use client";

import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  arxivCategories, arxivCategoryLabels, arxivNewListingsUrl, arxivPaperUrl, arxivResultLimit,
  githubOrigin, hackerNewsLinks, hackerNewsUrl, huggingFacePaperUrl, huggingFacePapersUrl, huggingFaceToday, isArxiv, isHackerNews,
  isHuggingFacePaper, isTrendshift, scoutCandidateSchema, trendingUrl, trendshiftRepositoryUrl, trendshiftTopicsUrl,
  type ArxivCandidate, type ArxivCategory, type HuggingFacePaperCandidate, type ScoutCandidate,
} from "@boldcap/scout";

const sources = {
  "hacker-news": { label: "Hacker News", url: hackerNewsUrl, empty: "No recent Launch HN or Show HN projects with a link were found." },
  trendshift: { label: "Trendshift", url: trendshiftTopicsUrl, empty: "No repositories were found for this Trendshift topic." },
  "github-trending": { label: "GitHub Trending", url: trendingUrl, empty: "No first-time Trending profiles met the contributor and history checks today." },
  arxiv: { label: "arXiv", url: arxivNewListingsUrl, empty: "No new papers in the selected areas for this edition." },
  "hugging-face-papers": { label: "Hugging Face Daily Papers", url: huggingFacePapersUrl, empty: "No Hugging Face papers were featured for this edition." },
} as const;

const link = "underline underline-offset-2";
const trendshiftTopics = ["llm-inference", "ai-infrastructure"];
type PaperCandidate = ArxivCandidate | HuggingFacePaperCandidate;
const scoutResultsSchema = z.object({ candidates: scoutCandidateSchema.array(), editionDate: z.iso.date().optional() });

function candidateCard(candidate: Exclude<ScoutCandidate, PaperCandidate>) {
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

function PaperResult({ paper, disabled, onReview }: { paper: PaperCandidate; disabled: boolean; onReview: (candidate: ScoutCandidate) => void }) {
  const [author, setAuthor] = useState("");
  const listedAuthors = paper.authors.slice(0, 5);
  const moreAuthors = paper.authors.length - listedAuthors.length;
  const url = isArxiv(paper) ? arxivPaperUrl(paper) : huggingFacePaperUrl(paper);
  const metadata = isArxiv(paper)
    ? paper.categories.join(" · ")
    : `Featured ${paper.featuredOn} · ${paper.upvotes.toLocaleString("en-US")} ${paper.upvotes === 1 ? "upvote" : "upvotes"}`;

  return <li className="space-y-2 py-3 last:pb-0">
    <div className="min-w-0 break-words">
      <a className={`font-medium ${link}`} href={url} target="_blank" rel="noreferrer">{paper.title}</a>
      <p className="text-sm text-[#53614f]">{listedAuthors.join(", ") || "No public authors listed"}{moreAuthors > 0 && ` and ${moreAuthors} more`}</p>
      <p className="mt-1 text-xs text-[#53614f]">{metadata}</p>
    </div>
    {paper.authors.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <select aria-label={`Author of ${paper.title}`} className="h-8 min-w-0 max-w-full rounded-md border bg-white px-2 text-sm" value={author} disabled={disabled} onChange={(event) => setAuthor(event.target.value)}>
        <option value="">Choose an author</option>
        {paper.authors.map((name, index) => <option key={index} value={name}>{name}</option>)}
      </select>
      <Button type="button" variant="outline" disabled={disabled || !author} onClick={() => onReview({ ...paper, selectedAuthor: author })}>Review author</Button>
    </div>}
  </li>;
}

export function Scout({ disabled, onReview }: { disabled: boolean; onReview: (candidate: ScoutCandidate) => void }) {
  const [source, setSource] = useState<keyof typeof sources>("hacker-news");
  const [topic, setTopic] = useState(trendshiftTopics[0]);
  const [categories, setCategories] = useState<readonly ArxivCategory[]>(arxivCategories);
  const [editionDate, setEditionDate] = useState<string>();
  const [results, setResults] = useState<z.infer<typeof scoutResultsSchema> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const current = sources[source];
  const isArxivSource = source === "arxiv";
  const isHuggingFaceSource = source === "hugging-face-papers";
  const loadLabel = isArxivSource || isHuggingFaceSource ? "Find papers" : "Find projects";
  const canLoad = !loading && !disabled && (!isArxivSource || categories.length > 0);
  const candidates = results?.candidates;

  function changeTopic(value: string) {
    setTopic(value);
    setResults(null);
    setError("");
  }

  async function load(event: FormEvent) {
    event.preventDefault();
    if (!canLoad) return;
    setLoading(true);
    setError("");
    setResults(null);
    try {
      const params = new URLSearchParams({ source });
      if (source === "trendshift") params.set("topic", topic.trim());
      if (isArxivSource) categories.forEach((category) => params.append("category", category));
      if (isHuggingFaceSource) params.set("date", editionDate || huggingFaceToday());
      const response = await fetch(`/api/scout?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Could not load ${current.label}.`);
      setResults(scoutResultsSchema.parse(data));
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
            setResults(null);
            setError("");
          }}>
            {Object.entries(sources).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {source === "trendshift" && <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">
          Topic slug
          <input className="h-8 rounded-md border bg-white px-2" placeholder="e.g. llm-inference" pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*" maxLength={80} required value={topic} disabled={loading || disabled} onChange={(event) => changeTopic(event.target.value)} />
        </label>}
        {isArxivSource && <fieldset className="flex flex-wrap gap-x-3 gap-y-1" disabled={loading || disabled}>
          <legend className="mb-1 text-sm font-medium">Areas of interest</legend>
          {arxivCategories.map((category) => <label key={category} className="flex min-h-8 items-center gap-1.5 text-sm">
            <input type="checkbox" checked={categories.includes(category)} onChange={(event) => {
              const checked = event.target.checked;
              setCategories((current) => checked ? [...current, category] : current.filter((value) => value !== category));
              setResults(null);
              setError("");
            }} />
            {arxivCategoryLabels[category]} ({category})
          </label>)}
        </fieldset>}
        {isHuggingFaceSource && <label className="grid gap-1 text-sm font-medium">
          Edition date
          <input type="date" className="h-8 rounded-md border bg-white px-2" value={editionDate ?? huggingFaceToday()} disabled={loading || disabled} onChange={(event) => {
            setEditionDate(event.target.value);
            setResults(null);
            setError("");
          }} />
        </label>}
        <Button type="submit" variant="outline" disabled={!canLoad}>{loading ? "Loading…" : loadLabel}</Button>
      </form>
      {source === "trendshift" && <div className="flex flex-wrap gap-2" role="group" aria-label="Trendshift topic presets">
        {trendshiftTopics.map((preset) => <Button key={preset} type="button" variant={topic === preset ? "secondary" : "outline"} aria-pressed={topic === preset} disabled={loading || disabled} onClick={() => changeTopic(preset)}>{preset}</Button>)}
      </div>}
      <p className="text-xs text-[#53614f]">
        <a className={link} href={current.url} target="_blank" rel="noreferrer">{current.label}</a>
        {source === "hacker-news" && " · Launch HN this week and Show HN in the past 24 hours"}
        {isArxivSource && (results?.editionDate
          ? ` · Edition ${results.editionDate}`
          : ` · Up to ${arxivResultLimit} new papers from the latest edition`)}
        {isHuggingFaceSource && editionDate === "" && " · Leave the date blank for today’s edition"}
      </p>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {candidates?.length === 0 && <p role="status" className="text-sm text-[#53614f]">{current.empty}</p>}
      {Boolean(candidates?.length) && <ul className="divide-y divide-[#e5e9e0] border-t border-[#e5e9e0]">
        {candidates?.map((candidate) => {
          if (isArxiv(candidate) || isHuggingFacePaper(candidate)) {
            return <PaperResult key={`${candidate.source}-${candidate.paperId}`} paper={candidate} disabled={disabled} onReview={onReview} />;
          }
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
