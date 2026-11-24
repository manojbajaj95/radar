import { z } from 'zod';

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
  title: z.string(),
  html_url: z.url(),
  state: z.enum(['open', 'closed']),
  created_at: z.iso.datetime(),
  draft: z.boolean(),
  user: z.object({
    login: z.string(),
    html_url: z.url(),
    type: z.string(),
  }).nullable(),
}));

type PullRequestSignal = {
  source: 'github-prs';
  repository: string;
  number: number;
  title: string;
  sourceUrl: string;
  author: string;
  authorProfileUrl: string;
  openedAt: string;
  draft: boolean;
};

export async function collectGitHubPullRequests(token?: string): Promise<PullRequestSignal[]> {
  const now = Date.now();
  const cutoff = now - dayMilliseconds;
  const headers = new Headers({
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2026-03-10',
  });
  if (token?.trim()) headers.set('Authorization', `Bearer ${token.trim()}`);

  const signals = new Map<string, PullRequestSignal>();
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
        signals.set(`${repository}#${pull.number}`, {
          source: 'github-prs',
          repository,
          number: pull.number,
          title: pull.title,
          sourceUrl: pull.html_url,
          author: pull.user.login,
          authorProfileUrl: pull.user.html_url,
          openedAt: pull.created_at,
          draft: pull.draft,
        });
      }
      const links = response.headers.get('link') ?? '';
      if (!/;\s*rel="next"/.test(links) || pullRequests.data.some((pull) => Date.parse(pull.created_at) < cutoff)) break;
    }
  }
  return [...signals.values()].sort((left, right) => right.openedAt.localeCompare(left.openedAt));
}
