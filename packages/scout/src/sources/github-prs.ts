import { z } from 'zod';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { accountPerson } from '@boldcap/scout/result';

const repositories = [
  'pytorch/pytorch',
  'tensorflow/tensorflow',
  'huggingface/transformers',
  'huggingface/diffusers',
  'jax-ml/jax',
  'ollama/ollama',
  'vllm-project/vllm',
  'sgl-project/sglang',
  'ggml-org/llama.cpp',
  'triton-lang/triton',
  'Dao-AILab/flash-attention',
  'NVIDIA/cutlass',
  'openxla/xla',
  'huggingface/trl',
  'verl-project/verl',
  'NVIDIA/Megatron-LM',
  'ray-project/ray',
  'duckdb/duckdb',
  'pola-rs/polars',
  'apache/arrow',
] as const;

const dayMilliseconds = 86_400_000;
const pageSchema = z.array(z.object({
  number: z.number().int().positive(),
  title: z.string().trim().min(1),
  html_url: z.httpUrl(),
  state: z.enum(['open', 'closed']),
  created_at: z.iso.datetime(),
  draft: z.boolean(),
  user: z.object({
    login: z.string().trim().min(1),
    html_url: z.httpUrl(),
    type: z.string(),
  }).nullable(),
}));

export async function collectGitHubPullRequests(token?: string): Promise<SignalWithPeople[]> {
  const now = Date.now();
  const observedAt = new Date(now).toISOString();
  const cutoff = now - dayMilliseconds;
  const headers = new Headers({
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2026-03-10',
  });
  if (token?.trim()) headers.set('Authorization', `Bearer ${token.trim()}`);

  const signals = new Map<string, SignalWithPeople>();
  for (const repository of repositories) {
    const url = new URL(`https://api.github.com/repos/${repository}/pulls`);
    url.search = new URLSearchParams({ state: 'open', sort: 'created', direction: 'desc', per_page: '30' }).toString();
    for (let page = 1; ; page++) {
      url.searchParams.set('page', String(page));
      const response = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(15_000) });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.headers.get('x-ratelimit-remaining') === '0') {
          throw new Error(`GitHub API rate limit reached while checking ${repository}. Retry after the limit resets or set GITHUB_TOKEN.`);
        }
        throw new Error(`GitHub returned HTTP ${response.status} for ${repository} pull requests.`);
      }
      const pullRequests = pageSchema.safeParse(await response.json());
      if (!pullRequests.success) throw new Error(`Could not read GitHub pull requests for ${repository}.`);

      for (const pull of pullRequests.data) {
        const openedAt = Date.parse(pull.created_at);
        if (openedAt < cutoff || openedAt > now || pull.state !== 'open' || pull.user?.type !== 'User') continue;
        signals.set(pull.html_url, {
          signal: { url: pull.html_url, source: 'github-prs', title: pull.title, occurredAt: pull.created_at, observedAt,
            extra: { repository, number: pull.number, draft: pull.draft } },
          people: [accountPerson(pull.user.html_url, pull.user.login, 'github', pull.html_url)],
        });
      }
      const links = response.headers.get('link') ?? '';
      if (!/;\s*rel="next"/.test(links) || pullRequests.data.some((pull) => Date.parse(pull.created_at) < cutoff)) break;
    }
  }
  return [...signals.values()].sort((left, right) => (right.signal.occurredAt ?? '').localeCompare(left.signal.occurredAt ?? ''));
}
