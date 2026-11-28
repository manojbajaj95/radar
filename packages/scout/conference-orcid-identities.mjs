import { collectConferenceOrcidLinks, conferenceOrcidSourceSchema } from './src/conference-orcid-identities.ts';

try {
  const [source, ...args] = process.argv.slice(2);
  const result = conferenceOrcidSourceSchema.safeParse(source);
  if (!result.success || args.length) throw new Error('Usage: yarn workspace @boldcap/scout <iclr-author-identities|icml-author-identities>');
  console.log(JSON.stringify(await collectConferenceOrcidLinks(result.data), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not collect conference author identity evidence.');
  process.exitCode = 1;
}
