import { conferenceSourceSchema, conferenceYearSchema } from '@boldcap/scout/conference-paper-candidate';
import { collectConferencePapers } from '@boldcap/scout/conference-papers';

try {
  const [source, year, ...otherArgs] = process.argv.slice(2);
  if (!conferenceSourceSchema.safeParse(source).success || otherArgs.length ||
      (year !== undefined && !conferenceYearSchema.safeParse(year).success)) {
    throw new Error(`Usage: yarn workspace @boldcap/scout <${conferenceSourceSchema.options.join('|')}> [YYYY]`);
  }
  const candidates = await collectConferencePapers(source, year);
  console.log(JSON.stringify(candidates, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load conference papers.');
  process.exitCode = 1;
}
