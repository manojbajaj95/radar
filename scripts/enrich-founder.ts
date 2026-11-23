import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { output, replaceFile } from './startup-experiment.ts';

const attributes = {
  identity_match: 'Evidence tying the person to the supplied company or public profile. Flag ambiguous matches.',
  public_profiles: 'Verified professional profile links, personal website, or public work portfolio.',
  background_summary: 'Short factual summary of the professional trajectory.',
  birth_year_and_age_range: 'Publicly documented birth year or approximate age range, with an as-of date. Omit exact birth date.',
  current_city_country: 'Publicly self-reported current city, region, and country, with only the precision the source supports.',
  location_history: 'Dated public cities or regions where the person lived, studied, or worked. Indicate the type of connection.',
  education_history: 'Institutions, degree levels, fields, attendance dates, and documented completion status for each entry.',
  research_specialization: 'Thesis topics, research areas, or relevant academic work attributable to the person.',
  academic_recognition: 'Dated academic awards, scholarships, or fellowships with context.',
  first_professional_role: 'Earliest documented professional position, employer, responsibilities, and dates.',
  last_job_before_first_venture: 'Most recent documented non-founder job before the earliest venture. Capture employer, title, dates, and scope.',
  last_job_before_reference_venture: 'Most recent documented non-founder job before the reference venture. Capture employer, title, dates, and scope.',
  employment_history: 'Chronological employment and operating roles, including employers, responsibility, and dates.',
  current_roles: 'Current public leadership or operating roles and organizations, with start dates where supported.',
  industry_experience: 'Industries and market segments worked in, with referenced periods. Compute years only when chronology supports it.',
  customer_and_problem_exposure: 'Firsthand experience with the customers, problems, or purchasing workflows relevant to a venture.',
  technical_experience: 'Engineering, design, research, data, or other technical work tied to attributable roles and artifacts.',
  product_execution: 'Products and launches the founder personally worked on, with contribution, dates, and evidence.',
  team_building: 'Evidence of whom the person hired or managed, size or scope where documented, and the relevant dates.',
  commercial_experience: 'Documented sales, pricing, distribution, partnerships, or customer acquisition responsibilities.',
  financial_responsibility: 'Documented budget, revenue, or P&L responsibility attributable to the person, with unit and date.',
  scaling_experience: 'Dated evidence of organization, product, or operations scale during the person’s tenure, and their specific responsibility.',
  prior_projects: 'Dated relevant side projects, open source, prototypes, or other work outside formal employment.',
  publications_and_patents: 'Works and inventions with attributable authorship, dates, and links.',
  independent_recognition: 'Dated professional awards or fellowships and the work for which they were awarded.',
  venture_history: 'Chronological ventures with names, aliases, role, dates, and exit or status when supported.',
  earliest_supported_venture: 'Earliest supported founding record, dates and aliases. Distinguish naming or incorporation conflicts.',
  reference_venture_milestones: 'Dated, cited milestones for the reference company, including size measures when available. Identify these as company-level evidence.',
  other_founding_roles: 'Documented founding roles at public-interest or research organizations, with dates and scope.',
  conflicts_and_unknowns: 'Material conflicts, gaps, and date precision limits. State what would resolve them.',
};

const api = 'https://api.parallel.ai/v1/tasks/runs';
const waitSeconds = 25;
const [name, company, profile, ...extra] = process.argv.slice(2);
if (!name?.trim() || !company?.trim() || extra.length) {
  throw new Error('Usage: node --env-file=.env.local scripts/enrich-founder.ts "<name>" "<known company>" ["<public profile>"]');
}
const key = process.env.PARALLEL_API_KEY?.trim();
if (!key) throw new Error('Set PARALLEL_API_KEY through the local environment');
const headers = { 'x-api-key': key, 'Content-Type': 'application/json' };
const input = {
  name,
  known_company: company,
  public_profile: profile ?? '',
  instructions: [
    'Research exactly this person using public professional information. Resolve identity before reporting claims.',
    'Use dated primary sources and attributable interviews where available. For each material claim capture when it applied and use the provider basis for citations.',
    'Use unknown where evidence is missing. Represent differing dates and claims explicitly, without picking a date unsupported by the sources.',
    'Only report broad public locations. Avoid contact details, private addresses, and exact birth dates.',
    'Keep personal operating responsibility distinct from company-wide outcomes. Do not infer skills, title scope, or venture success from prestige or profile visibility.',
    'Keep education, roles, and work chronological. Identify facts that were available before the reference venture and those observed afterward.',
  ].join(' '),
};

const created = await fetch(api, {
  headers,
  method: 'POST',
  redirect: 'error',
  signal: AbortSignal.timeout(20_000),
  body: JSON.stringify({
    processor: 'pro',
    input,
    task_spec: {
      output_schema: {
        type: 'json',
        json_schema: {
          type: 'object',
          properties: Object.fromEntries(Object.entries(attributes).map(([field, description]) =>
            [field, { type: 'string', description }])),
          required: Object.keys(attributes),
          additionalProperties: false,
        },
      },
    },
  }),
});
if (!created.ok) throw new Error(`Parallel Task API submission returned HTTP ${created.status}`);
const { run_id: runId } = await created.json() as { run_id?: string };
if (!runId || !/^trun_[a-z0-9]+$/i.test(runId)) throw new Error('Parallel did not return a valid run ID');
console.log(`Submitted ${Object.keys(attributes).length} founder attributes in run ${runId}`);

for (let attempt = 0; attempt < 24; attempt++) {
  const result = await fetch(`${api}/${encodeURIComponent(runId)}/result?timeout=${waitSeconds}`, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout((waitSeconds + 5) * 1000),
  });
  if (result.status === 408) continue;
  if (!result.ok) throw new Error(`Parallel Task API result returned HTTP ${result.status} for ${runId}`);
  const payload = await result.json() as {
    run?: { status?: string };
    output?: { content?: Record<string, unknown>; basis?: unknown[] };
  };
  if (payload.run?.status !== 'completed' || !payload.output?.content || !Array.isArray(payload.output.basis)) {
    throw new Error(`Parallel run ${runId} returned no completed structured result with provenance`);
  }
  const missingFields = Object.keys(attributes).filter(field => typeof payload.output?.content?.[field] !== 'string');
  if (missingFields.length) throw new Error(`Parallel run ${runId} omitted structured fields: ${missingFields.join(', ')}`);
  const directory = join(output, 'enrichment');
  await mkdir(directory, { recursive: true });
  const path = join(directory, `${runId}.json`);
  await replaceFile(path, JSON.stringify({ input: { name, company, profile: profile ?? '' }, ...payload }, null, 2) + '\n');
  console.log(`Saved founder enrichment to ${path}`);
  process.exit(0);
}
throw new Error(`Parallel run ${runId} did not finish within the polling window`);
