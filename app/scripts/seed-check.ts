// `bun run seed:check` -- brings up the e2e stack, runs the demo seed
// (demo-practice.ts) to the end against the BFF the checkout builds, and
// tears the stack down. CI runs it (#3265) so a pull request that removes
// something the seed reads fails there and not on the next person's
// `dev:full`. The same stack as dev:full without the dev servers.
import { request } from '@playwright/test';
import { DEV_SERVER_ORIGIN } from '../e2e/ports';
import { startStack, stopStack } from '../e2e/stack';
import { demoSummary, mintPortalLinks, seedDemoPractice } from './demo-practice';

stopStack({ quiet: true });
await startStack(DEV_SERVER_ORIGIN);
const context = await request.newContext();
try {
	const practice = await seedDemoPractice(context);
	console.log(demoSummary(practice, await mintPortalLinks(context)));
} catch (error) {
	console.error('seed:check: the demo seed did not run to the end:', error);
	process.exitCode = 1;
} finally {
	await context.dispose();
	stopStack();
}
