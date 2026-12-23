import { page } from 'vitest/browser';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import HourVisits from './HourVisits.svelte';
import type { HourVisit } from './HourVisits.types.js';

const visit = (visitId: string, overrides: Partial<HourVisit> = {}): HourVisit => ({
	visitId,
	minutes: 240,
	kind: 'daytime',
	when: 'Mon Dec 14, 1:00pm',
	at: '2026-12-14T18:00:00Z',
	name: 'Priya Raman',
	...overrides
});

const act = createRawSnippet<[HourVisit]>((row) => ({ render: () => `<button>Act on ${row().visitId}</button>` }));

async function setup(visits: HourVisit[], hasAct = false) {
	await render(HourVisits, { visits, noun: 'visits', act: hasAct ? act : undefined });
}

describe('HourVisits', () => {
	it('says how long, when and which Doula, with the act the caller gives', async () => {
		await setup([visit('a', { minutes: 480, kind: 'overnight' }), visit('b', { when: undefined, at: undefined })], true);

		await expect.element(page.getByRole('listitem').nth(0)).toHaveTextContent('8 hours overnight Mon Dec 14, 1:00pm Priya Raman');
		await expect.element(page.getByRole('listitem').nth(1)).toHaveTextContent('4 hours No date Priya Raman');
		await expect.element(page.getByRole('button', { name: 'Act on b' })).toBeVisible();
	});

	it('shows the newest twelve, then every one, with focus on the first it added', async () => {
		await setup(Array.from({ length: 14 }, (_, index) => visit(`v${index}`)));
		expect(page.getByRole('listitem').elements()).toHaveLength(12);

		await page.getByRole('button', { name: 'Show all 14 visits' }).click();

		await expect.element(page.getByRole('listitem').nth(12)).toHaveFocus();
		expect(page.getByRole('listitem').elements()).toHaveLength(14);
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});
});
