import { arxivCategories, arxivPaperUrl } from '@boldcap/scout/arxiv-candidate';
import { collectArxiv } from '@boldcap/scout/arxiv';

try {
  const { candidates } = await collectArxiv(arxivCategories, Infinity);
  console.log(JSON.stringify(candidates.map((candidate) => ({ ...candidate, sourceUrl: arxivPaperUrl(candidate) })), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load arXiv.');
  process.exitCode = 1;
}
