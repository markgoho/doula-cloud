import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import payerRates from '#lib/payerRates.json';
import MedicaidBilling from './MedicaidBilling.svelte';

// The most New York Medicaid pays for one pregnancy in a region, in dollars:
// every visit it allows, and the birth.
function most(region: string): string {
	const newYork = payerRates.payers.find(({ id }) => id === 'medicaid-ny');
	let cents = 0;
	const services = newYork?.services ?? [];
	for (const { limits, rates } of services) {
		const count = limits.find((limit) => limit.kind === 'count' && limit.per === 'pregnancy');
		const rate = rates.findLast((offered) => offered.region === region);
		cents += (count?.max ?? 0) * (rate?.cents ?? 0);
	}
	return `$${Math.round(cents / 100).toLocaleString('en-US')}`;
}

describe('MedicaidBilling', () => {
	it('prints what New York Medicaid pays, as the rates file has it', async () => {
		await render(MedicaidBilling);
		await expect
			.element(testPage.getByText(`up to ${most('nyc')} for one pregnancy in New York City, and up to ${most('rest-of-state')}`, { exact: false }))
			.toBeVisible();
	});

	it('says that it is turned on for one practice at a time before it lists what it does', async () => {
		await render(MedicaidBilling);
		const text = document.body.textContent;
		expect(text).toContain("Medicaid billing isn't on yet. After DoulaCloud opens, I'll turn it on for one practice at a time.");
		expect(text.indexOf('one practice at a time')).toBeLessThan(text.indexOf('Check that Medicaid covers your client'));
	});

	it('adds what another tool says about claims, on a page that compares', async () => {
		await render(MedicaidBilling, { theirs: "Its pages don't mention Medicaid." });
		await expect.element(testPage.getByText("Its pages don't mention Medicaid.")).toBeVisible();
	});
});
