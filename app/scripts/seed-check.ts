// `bun run seed:check` -- brings up the e2e stack, runs the demo seed
// (demo-practice.ts) and then every scenario seed:scenario lists
// (scenarios.ts), each to the end, against the BFF the checkout builds, and
// tears the stack down. CI runs it (#3265, #4487) so a pull request that
// removes something a seed reads fails there and not on the next person's
// `dev:full` or walk. A scenario that stops is named and the rest still run.
// The same stack as dev:full without the dev servers.
import { request } from '@playwright/test';
import { DEV_SERVER_ORIGIN } from '../e2e/ports';
import { REQUEST_LIMIT_MS, startCleanStack, stopStack } from '../e2e/stack';
import { demoSummary, mintPortalLinks, seedDemoPractice } from './demo-practice';
import { SCENARIOS, type Scenario } from './scenarios';

async function didRunToTheEnd(what: string, work: (context: Awaited<ReturnType<typeof request.newContext>>) => Promise<unknown>): Promise<boolean> {
	const context = await request.newContext({ timeout: REQUEST_LIMIT_MS });
	const started = Date.now();
	try {
		await work(context);
		console.log(`seed:check: ${what} ran to the end in ${((Date.now() - started) / 1000).toFixed(1)}s`);
		return true;
	} catch (error) {
		console.error(`seed:check: ${what} did not run to the end:`, error);
		process.exitCode = 1;
		return false;
	} finally {
		await context.dispose();
	}
}

await startCleanStack(DEV_SERVER_ORIGIN);
try {
	const isSeeded = await didRunToTheEnd('the demo seed', async (context) => {
		const practice = await seedDemoPractice(context);
		console.log(demoSummary(practice, await mintPortalLinks(context)));
	});
	if (isSeeded) {
		for (const [name, scenario] of Object.entries<Scenario>(SCENARIOS)) {
			for (const flags of [[], ...Object.keys(scenario.flags ?? {}).map((flag) => [flag])]) {
				await didRunToTheEnd(['scenario', name, ...flags].join(' '), (context) => scenario.run(context, new Set(flags)));
			}
		}
	}
} finally {
	await stopStack();
}
