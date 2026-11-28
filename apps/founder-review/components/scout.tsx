"use client";

import { useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  arxivCategories, arxivCategoryLabels, arxivNewListingsUrl, arxivResultLimit,
  conferenceCatalogUrl, conferenceDefaultYear, conferenceLabel, conferenceLabels, conferenceSourceSchema,
  conferenceYearSchema, defaultConferenceYear,
  githubOrigin, hackerNewsUrl, huggingFacePapersUrl, huggingFaceToday, isArxiv, isConferencePaper, isHackerNews,
  isHuggingFacePaper, isTrendshift, reviewCandidate, signalWithPeopleSchema, trendingUrl, trendshiftTopicsUrl,
  type ArxivCandidate, type ArxivCategory, type ConferencePaperCandidate, type HuggingFacePaperCandidate, type ScoutCandidate, type SignalWithPeople,
} from "@boldcap/scout";

const conferenceSources = Object.fromEntries(conferenceSourceSchema.options.map((source) => [
  source,
  { label: conferenceLabels[source], url: conferenceCatalogUrl(source, conferenceDefaultYear(source)), empty: "No public main-track papers were found for this edition." },
]));

const sources = {
  "hacker-news": { label: "Hacker News", url: hackerNewsUrl, empty: "No recent Launch HN or Show HN projects with a link were found." },
  trendshift: { label: "Trendshift", url: trendshiftTopicsUrl, empty: "No repositories were found for this Trendshift topic." },
  "github-trending": { label: "GitHub Trending", url: trendingUrl, empty: "No first-time Trending profiles met the contributor and history checks today." },
  arxiv: { label: "arXiv", url: arxivNewListingsUrl, empty: "No new papers in the selected areas for this edition." },
  "hugging-face-papers": { label: "Hugging Face Daily Papers", url: huggingFacePapersUrl, empty: "No Hugging Face papers were featured for this edition." },
  ...conferenceSources,
} as const;

const link = "underline underline-offset-2";
const trendshiftTopics = ["llm-inference", "ai-infrastructure"];
const conferencePageSize = 20;
type PaperCandidate = ArxivCandidate | HuggingFacePaperCandidate | ConferencePaperCandidate;
const scoutResultsSchema = z.object({ results: signalWithPeopleSchema.array(), editionDate: z.iso.date().optional() });

function projectDetails(candidate: Exclude<ScoutCandidate, PaperCandidate>) {
  if (isHackerNews(candidate)) {
    return <>
      <a className={`text-sm ${link}`} href={candidate.projectUrl} target="_blank" rel="noreferrer">Project</a>
      <p className="mt-1 text-xs text-muted-foreground">{candidate.postedAt.slice(0, 10)} UTC · {candidate.points} points · {candidate.comments} comments</p>
    </>;
  }
  if (isTrendshift(candidate)) {
    return <p className="text-sm text-muted-foreground"><a className={link} href={`${githubOrigin}/${candidate.repository}`} target="_blank" rel="noreferrer">GitHub</a> · {candidate.topic} · Checked {candidate.observedAt.slice(0, 10)} UTC</p>;
  }
  return <>
    <p className="mt-1 text-xs text-muted-foreground">{candidate.starsToday.toLocaleString("en-US")} stars today · Checked {candidate.observedAt.slice(0, 10)} UTC</p>
    {candidate.historyFrom && <p className="mt-1 text-xs text-muted-foreground">First recorded Daily Trending appearance · History checked since {candidate.historyFrom}</p>}
  </>;
}

function PaperResult({ paper, result, disabled, onReview }: { paper: PaperCandidate; result: SignalWithPeople; disabled: boolean; onReview: (candidate: ScoutCandidate) => void }) {
  const [authorIndex, setAuthorIndex] = useState("");
  const listedAuthors = result.people.slice(0, 5).map(({ name }) => name);
  const moreAuthors = result.people.length - listedAuthors.length;
  let metadata: string;
  if (isArxiv(paper)) {
    metadata = paper.categories.join(" · ");
  } else if (isConferencePaper(paper)) {
    metadata = `${conferenceLabel(paper)} · Main track`;
  } else {
    metadata = `Featured ${paper.featuredOn} · ${paper.upvotes.toLocaleString("en-US")} ${paper.upvotes === 1 ? "upvote" : "upvotes"}`;
  }

  return <li className="space-y-2 py-3 last:pb-0">
    <div className="min-w-0 break-words">
      <a className={`font-medium ${link}`} href={result.signal.url} target="_blank" rel="noreferrer">{paper.title}</a>
      <p className="text-sm text-muted-foreground">{listedAuthors.join(", ") || "No public authors listed"}{moreAuthors > 0 && ` and ${moreAuthors} more`}</p>
      <p className="mt-1 text-xs text-muted-foreground">{metadata}</p>
    </div>
    {result.people.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <select aria-label={`Author of ${paper.title}`} className="h-8 min-w-0 max-w-full rounded-md border bg-card px-2 text-sm" value={authorIndex} disabled={disabled} onChange={(event) => setAuthorIndex(event.target.value)}>
        <option value="">Choose an author</option>
        {result.people.map(({ name }, index) => <option key={index} value={index}>{name}</option>)}
      </select>
      <Button type="button" variant="outline" disabled={disabled || !authorIndex} onClick={() => {
        const candidate = reviewCandidate(result, Number(authorIndex));
        if (candidate) onReview(candidate);
      }}>Review author</Button>
    </div>}
  </li>;
}

export function Scout({ disabled, onReview }: { disabled: boolean; onReview: (candidate: ScoutCandidate) => void }) {
  const [source, setSource] = useState<keyof typeof sources>("hacker-news");
  const [topic, setTopic] = useState(trendshiftTopics[0]);
  const [categories, setCategories] = useState<readonly ArxivCategory[]>(arxivCategories);
  const [editionDate, setEditionDate] = useState<string>();
  const [conferenceYear, setConferenceYear] = useState(defaultConferenceYear);
  const [paperSearch, setPaperSearch] = useState("");
  const [paperPage, setPaperPage] = useState(0);
  const [view, setView] = useState<"signals" | "people">("signals");
  const [peoplePage, setPeoplePage] = useState(0);
  const [results, setResults] = useState<z.infer<typeof scoutResultsSchema> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const current = sources[source];
  const isArxivSource = source === "arxiv";
  const isHuggingFaceSource = source === "hugging-face-papers";
  const conference = conferenceSourceSchema.safeParse(source);
  const isConferenceSource = conference.success;
  const loadLabel = isArxivSource || isHuggingFaceSource || isConferenceSource ? "Find papers" : "Find projects";
  const canLoad = !loading && !disabled && (!isArxivSource || categories.length > 0);
  const entries = results?.results;
  const query = paperSearch.trim().toLowerCase();
  const matchingPapers = isConferenceSource && entries
    ? entries.filter(({ signal, people }) => (
      signal.title.toLowerCase().includes(query) || people.some(({ name }) => name.toLowerCase().includes(query))
    ))
    : undefined;
  const firstPaper = paperPage * conferencePageSize;
  const visibleSignals = matchingPapers?.slice(firstPaper, firstPaper + conferencePageSize) ?? entries;
  const peopleWithSignals = view === "people"
    ? (entries ?? []).flatMap((result) => result.people.map((person, index) => ({ person, result, index })))
    : [];
  const firstPerson = peoplePage * conferencePageSize;
  const visiblePeople = peopleWithSignals.slice(firstPerson, firstPerson + conferencePageSize);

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
    setPaperSearch("");
    setPaperPage(0);
    setPeoplePage(0);
    try {
      const params = new URLSearchParams({ source });
      if (source === "trendshift") params.set("topic", topic.trim());
      if (isArxivSource) categories.forEach((category) => params.append("category", category));
      if (isHuggingFaceSource) params.set("date", editionDate || huggingFaceToday());
      if (isConferenceSource) params.set("year", conferenceYear);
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
    <section aria-labelledby="scout-title" className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <h2 id="scout-title" className="font-semibold">Scout</h2>
      <form onSubmit={load} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">
          Source
          <select className="h-8 rounded-md border bg-card px-2" value={source} disabled={loading || disabled} onChange={(event) => {
            const value = event.target.value as keyof typeof sources;
            const selectedConference = conferenceSourceSchema.safeParse(value);
            setSource(value);
            if (selectedConference.success) setConferenceYear(conferenceDefaultYear(selectedConference.data));
            setResults(null);
            setError("");
          }}>
            {Object.entries(sources).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {source === "trendshift" && <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">
          Topic slug
          <input className="h-8 rounded-md border bg-card px-2" placeholder="e.g. llm-inference" pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*" maxLength={80} required value={topic} disabled={loading || disabled} onChange={(event) => changeTopic(event.target.value)} />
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
          <input type="date" className="h-8 rounded-md border bg-card px-2" value={editionDate ?? huggingFaceToday()} disabled={loading || disabled} onChange={(event) => {
            setEditionDate(event.target.value);
            setResults(null);
            setError("");
          }} />
        </label>}
        {isConferenceSource && <label className="grid gap-1 text-sm font-medium">
          Conference year
          <input className="h-8 w-24 rounded-md border bg-card px-2" inputMode="numeric" pattern="20[0-9]{2}" maxLength={4} required value={conferenceYear} disabled={loading || disabled} onChange={(event) => {
            setConferenceYear(event.target.value);
            setResults(null);
            setError("");
          }} />
        </label>}
        <Button type="submit" variant="outline" disabled={!canLoad}>{loading ? "Loading…" : loadLabel}</Button>
      </form>
      {source === "trendshift" && <div className="flex flex-wrap gap-2" role="group" aria-label="Trendshift topic presets">
        {trendshiftTopics.map((preset) => <Button key={preset} type="button" variant={topic === preset ? "secondary" : "outline"} aria-pressed={topic === preset} disabled={loading || disabled} onClick={() => changeTopic(preset)}>{preset}</Button>)}
      </div>}
      <p className="text-xs text-muted-foreground">
        <a className={link} href={conference.success && conferenceYearSchema.safeParse(conferenceYear).success ? conferenceCatalogUrl(conference.data, conferenceYear) : current.url} target="_blank" rel="noreferrer">{current.label}</a>
        {source === "hacker-news" && " · Launch HN this week and Show HN in the past 24 hours"}
        {isArxivSource && (results?.editionDate
          ? ` · Edition ${results.editionDate}`
          : ` · Up to ${arxivResultLimit} new papers from the latest edition`)}
        {isHuggingFaceSource && editionDate === "" && " · Leave the date blank for today’s edition"}
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {entries?.length === 0 && <p role="status" className="text-sm text-muted-foreground">{current.empty}</p>}
      {Boolean(entries?.length) && <div className="flex gap-2" role="group" aria-label="Scout results view">
        <Button type="button" variant={view === "signals" ? "secondary" : "outline"} aria-pressed={view === "signals"} onClick={() => setView("signals")}>Signals</Button>
        <Button type="button" variant={view === "people" ? "secondary" : "outline"} aria-pressed={view === "people"} onClick={() => setView("people")}>People</Button>
      </div>}
      {view === "signals" && matchingPapers && Boolean(entries?.length) && <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">
          Filter by title or author
          <input type="search" className="h-8 rounded-md border bg-card px-2" value={paperSearch} onChange={(event) => {
            setPaperSearch(event.target.value);
            setPaperPage(0);
          }} />
        </label>
        <p role="status" className="text-sm text-muted-foreground">{matchingPapers.length
          ? `${firstPaper + 1}–${Math.min(firstPaper + conferencePageSize, matchingPapers.length)} of ${matchingPapers.length} papers`
          : "No matching papers."}</p>
        {matchingPapers.length > conferencePageSize && <>
          <Button type="button" variant="outline" disabled={!paperPage} onClick={() => setPaperPage(paperPage - 1)}>Previous</Button>
          <Button type="button" variant="outline" disabled={firstPaper + conferencePageSize >= matchingPapers.length} onClick={() => setPaperPage(paperPage + 1)}>Next</Button>
        </>}
      </div>}
      {view === "signals" && Boolean(visibleSignals?.length) && <ul className="divide-y divide-[#e5e9e0] border-t border-border">
        {visibleSignals?.map((result) => {
          const { signal, people } = result;
          const candidate = reviewCandidate(result);
          if (!candidate) return <li key={signal.url} className="py-3"><a className={link} href={signal.url} target="_blank" rel="noreferrer">{signal.title}</a></li>;
          if (isArxiv(candidate) || isHuggingFacePaper(candidate) || isConferencePaper(candidate)) {
            return <PaperResult key={signal.url} paper={candidate} result={result} disabled={disabled} onReview={onReview} />;
          }
          return <li key={signal.url} className="space-y-2 py-3 last:pb-0">
            <a className={`break-words font-medium ${link}`} href={signal.url} target="_blank" rel="noreferrer">{signal.title}</a>
            {projectDetails(candidate)}
            {people.length ? <ul className="space-y-2">
              {people.map((person, index) => <li key={index} className="flex flex-wrap items-center gap-2 text-sm">
                {person.links?.[0] ? <a className={link} href={person.links[0].url} target="_blank" rel="noreferrer">{person.name}</a> : person.name}
                <Button type="button" variant="outline" disabled={disabled} aria-label={`Review ${person.name}`} onClick={() => {
                  const selected = reviewCandidate(result, index);
                  if (selected) onReview(selected);
                }}>Review profile</Button>
              </li>)}
            </ul> : <Button type="button" variant="outline" disabled={disabled} onClick={() => onReview(candidate)}>Review project</Button>}
          </li>;
        })}
      </ul>}
      {view === "people" && Boolean(entries?.length) && (
        visiblePeople.length ? <>
          <ul className="divide-y divide-[#e5e9e0] border-t border-border">
            {visiblePeople.map(({ person, result, index }) => {
              const candidate = reviewCandidate(result, index);
              return <li key={`${result.signal.url}:${index}`} className="space-y-2 py-3 last:pb-0">
                {person.links?.[0] ? <a className={`font-medium ${link}`} href={person.links[0].url} target="_blank" rel="noreferrer">{person.name}</a> : <p className="font-medium">{person.name}</p>}
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <a className={link} href={result.signal.url} target="_blank" rel="noreferrer">{result.signal.title}</a>
                  {candidate && <Button type="button" variant="outline" disabled={disabled} aria-label={`Review ${person.name} from ${result.signal.title}`} onClick={() => onReview(candidate)}>Review profile</Button>}
                </div>
              </li>;
            })}
          </ul>
          {peopleWithSignals.length > conferencePageSize && <div className="flex items-center gap-2">
            <Button type="button" variant="outline" disabled={!peoplePage} onClick={() => setPeoplePage(peoplePage - 1)}>Previous</Button>
            <Button type="button" variant="outline" disabled={firstPerson + conferencePageSize >= peopleWithSignals.length} onClick={() => setPeoplePage(peoplePage + 1)}>Next</Button>
            <p role="status" className="text-sm text-muted-foreground">{firstPerson + 1}–{Math.min(firstPerson + conferencePageSize, peopleWithSignals.length)} of {peopleWithSignals.length} results</p>
          </div>}
        </> : <p role="status" className="text-sm text-muted-foreground">No people were listed by this source.</p>
      )}
    </section>
  );
}
