import { collectProductHunt, productHuntDateSchema } from '@boldcap/scout/product-hunt';

try {
  const [date, ...otherArgs] = process.argv.slice(2);
  if (otherArgs.length || (date !== undefined && !productHuntDateSchema.safeParse(date).success)) {
    throw new Error('Usage: yarn workspace @boldcap/scout product-hunt [YYYY-MM-DD]');
  }
  const results = await collectProductHunt({ date, token: process.env.PRODUCT_HUNT_TOKEN });
  console.log(JSON.stringify(results, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load Product Hunt.');
  process.exitCode = 1;
}
