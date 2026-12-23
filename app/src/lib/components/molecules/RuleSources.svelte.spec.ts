import '#lib/styles/app.css';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { chargeRule, otherZipsRule, regionRule } from '#testing/claimRules.js';
import RuleSources from './RuleSources.svelte';

const summary = 'Rules and sources for line 1';

async function open(...rules: (typeof chargeRule)[]) {
	await render(RuleSources, { summary, rules });
	await page.getByText(summary).click();
}

describe('RuleSources.svelte', () => {
	it('keeps the rules closed until asked', async () => {
		await render(RuleSources, { summary, rules: [chargeRule] });

		await expect.element(page.getByText(chargeRule.says)).not.toBeVisible();
	});

	it('says a stated rule with its source and the day it was checked, and claims no reading', async () => {
		await open(chargeRule);

		await expect.element(page.getByText(chargeRule.says)).toBeVisible();
		await expect.element(page.getByRole('link', { name: /General Billing Guidelines/ })).toHaveAttribute('href', chargeRule.sources[0]?.url);
		await expect.element(page.getByText('Last checked: Dec 22, 2026')).toBeVisible();
		expect(page.getByText("DoulaCloud's reading").elements()).toHaveLength(0);
	});

	it("marks a rule no source states as DoulaCloud's reading", async () => {
		await open(otherZipsRule);

		await expect.element(page.getByText("DoulaCloud's reading")).toBeVisible();
		await expect.element(page.getByText('Last checked: Dec 12, 2026')).toBeVisible();
	});

	it('gives a written answer in its own words, with who answered and when', async () => {
		await open(regionRule);

		await expect.element(page.getByText(/zip code determines the reimbursement rate/)).toBeVisible();
		await expect.element(page.getByText(/^Written answer: New York State Medicaid.*, Dec 17, 2026$/)).toBeVisible();
	});
});
