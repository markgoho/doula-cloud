import { describe, expect, it } from 'vitest';
import { load } from './+page.js';

function arrive(search: string) {
	try {
		load({ params: { practiceId: 'practice-1' }, url: new URL(`https://example.test/practices/practice-1/billing${search}`) } as Parameters<typeof load>[0]);
	} catch (error) {
		return error as { status: number; location: string };
	}
	throw new Error('the old Credits address did not redirect');
}

describe('the old Credits address', () => {
	it('sends a person to Credits under Settings', () => {
		const redirect = arrive('');

		expect(redirect.status).toBe(308);
		expect(redirect.location).toBe('/practices/practice-1/settings/credits');
	});

	it("keeps Stripe's checkout result", () => {
		expect(arrive('?checkout=success').location).toBe('/practices/practice-1/settings/credits?checkout=success');
	});
});
