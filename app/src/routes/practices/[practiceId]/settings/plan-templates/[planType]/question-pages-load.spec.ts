import { describe, expect, it, vi } from 'vitest';
import { defined } from '#testing/defined.js';
import { loadEvent } from '#testing/loadEvent.js';
import { load } from './+layout.js';

vi.mock('$app/paths', () => ({
	resolve: (route: string, parameters: Record<string, string>) =>
		route.replaceAll(/\[(\w+)\]/g, (_match, key: string) => defined(parameters[key]))
}));

/*
 * #2244: a question's own page and "What kind of answer" both end in a
 * save that plans/mount.go refuses to a Doula. The
 * list draws no way in for anyone else, and this load sends someone who
 * arrives by address anyway to the list, which she may read.
 */
async function run(roles: string[], planType = 'birth_plan') {
	const parent = vi.fn().mockResolvedValue({ session: { practiceId: 'practice-1', roles } });
	return load(loadEvent(load, { parent, params: { practiceId: 'practice-1', planType } }));
}

describe('plan-templates/[planType]/+layout.ts load (#2244)', () => {
	it('lets an Owner through', async () => {
		await expect(run(['owner'])).resolves.toEqual({});
	});

	it('lets an Admin through', async () => {
		await expect(run(['admin'])).resolves.toEqual({});
	});

	it('sends a Doula to the list, on the plan type she came for', async () => {
		await expect(run(['doula'])).rejects.toMatchObject({
			status: 307,
			location: '/practices/practice-1/settings/plan-templates?plan=birth_plan'
		});
	});

	it('sends her to the Care Plan list when the address names no plan type', async () => {
		await expect(run(['doula'], 'nonsense')).rejects.toMatchObject({
			status: 307,
			location: '/practices/practice-1/settings/plan-templates'
		});
	});
});
