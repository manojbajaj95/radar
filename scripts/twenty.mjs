import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Deliberately fixed: apps/twenty is an incomplete imported baseline, not a deploy target.
const root = fileURLToPath(new URL('../', import.meta.url));
const app = fileURLToPath(new URL('../apps/investment-decisions', import.meta.url));
const commands = {
  build: ['app', 'build', '--path', app],
  plan: ['app', 'plan', '--path', app, '--remote', 'boldcap', '--no-prune', '--no-input'],
  deploy: ['app', 'apply', '--path', app, '--remote', 'boldcap', '--no-prune', '--no-input'],
  decision: ['app', 'exec', '--path', app, '--remote', 'boldcap', '--no-input', '--name', 'record-investment-decision'],
  enrichment: ['app', 'exec', '--path', app, '--remote', 'boldcap', '--no-input', '--name', 'person-enrichment'],
};
const [command, ...extra] = process.argv.slice(2);
let validArguments = true;
for (let index = 0; index < extra.length; index += 1) {
  if (extra[index] === '--json') continue;
  if ((command === 'decision' || command === 'enrichment') && extra[index] === '--payload' && extra[index + 1] && !extra[index + 1].startsWith('--')) { index += 1; continue; }
  validArguments = false;
}
if (!Object.hasOwn(commands, command) || !validArguments) {
  console.error('Usage: yarn <build|plan|deploy> [--json], or yarn <decision:exec|enrichment> --payload <json|@file> [--json]. Target: Investment Decisions on boldcap.');
  process.exit(1);
}
// Twenty 2.59 validates and packages an app-local lockfile. Derive it only for
// the CLI operation so Yarn still discovers the single root workspace normally.
const appLock = join(app, 'yarn.lock');
let exitCode = 1;
try {
  copyFileSync(join(root, 'yarn.lock'), appLock, constants.COPYFILE_EXCL);
  try {
    const result = spawnSync('twenty', [...commands[command], ...extra], { cwd: root, stdio: 'inherit' });
    if (result.error) console.error(result.error.message);
    exitCode = result.status ?? 1;
  } finally {
    unlinkSync(appLock);
  }
} catch (error) {
  console.error(error.message);
}
process.exit(exitCode);
