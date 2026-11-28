import { collectNeuripsAuthorEvidence } from './src/neurips-author-identities.ts';

try {
  const [year, ...otherArgs] = process.argv.slice(2);
  if (otherArgs.length) throw new Error('Usage: yarn workspace @boldcap/scout neurips-author-identities [YYYY]');
  console.log(JSON.stringify(await collectNeuripsAuthorEvidence(year), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not collect NeurIPS author identity evidence.');
  process.exitCode = 1;
}
