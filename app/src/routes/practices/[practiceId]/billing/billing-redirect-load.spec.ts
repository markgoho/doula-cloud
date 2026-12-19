import { describe, expect, it } from 'vitest';
import { load } from './+page.js';

async function arrive(search: string) {
	try {
		await load({ params: { practiceId: 'practice-1' }, url: new URL(`https://example.test/practices/practice-1/billing${search}`) } as Parameters<typeof load>[0]);
	} catch (error) {
		return error as { status: number; location: string };
	}
	throw new Error('the old Credits address did not redirect');
}

describe('the old Credits address', () => {
	it('sends a person to Credits under Settings', async () => {
		const redirect = await arrive('');

		expect(redirect.status).toBe(308);
		expect(redirect.location).toBe('/practices/practice-1/settings/credits');
	});

	it("keeps Stripe's checkout result", async () => {
		const redirect = await arrive('?checkout=success');
		expect(redirect.location).toBe('/practices/practice-1/settings/credits?checkout=success');
	});
});
