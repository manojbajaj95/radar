import { arxivCategories } from '@boldcap/scout/arxiv-candidate';
import { collectArxiv } from '@boldcap/scout/arxiv';

try {
  const { results } = await collectArxiv(arxivCategories, Infinity);
  console.log(JSON.stringify(results, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load arXiv.');
  process.exitCode = 1;
}
