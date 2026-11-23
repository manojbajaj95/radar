import { huggingFacePaperDateSchema, huggingFacePaperUrl } from '@boldcap/scout/hugging-face-paper-candidate';
import { collectHuggingFacePapers } from '@boldcap/scout/hugging-face-papers';

try {
  const [date, ...otherArgs] = process.argv.slice(2);
  if (otherArgs.length || (date !== undefined && !huggingFacePaperDateSchema.safeParse(date).success)) {
    throw new Error('Usage: yarn workspace @boldcap/scout hugging-face-papers [YYYY-MM-DD]');
  }
  const candidates = await collectHuggingFacePapers(date);
  console.log(JSON.stringify(candidates.map((candidate) => ({ ...candidate, sourceUrl: huggingFacePaperUrl(candidate) })), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load Hugging Face Daily Papers.');
  process.exitCode = 1;
}
