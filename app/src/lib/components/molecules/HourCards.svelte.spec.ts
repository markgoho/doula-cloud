import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { HoursBalance } from '#lib/hours.js';
import HourCards from './HourCards.svelte';

const daytime: HoursBalance = { kind: 'daytime', boughtMinutes: 1200, usedMinutes: 630, leftMinutes: 570, overMinutes: 0 };
const overnight: HoursBalance = { kind: 'overnight', boughtMinutes: 1440, usedMinutes: 1560, leftMinutes: 0, overMinutes: 120 };

async function setup(balances: HoursBalance[], leftWord?: 'left' | 'unused') {
	await render(HourCards, { balances, boughtWord: 'bought', leftWord });
}

const card = (index: number) => page.getByRole('listitem').nth(index);

describe('HourCards', () => {
	it('says daytime and overnight apart, and hours over as over', async () => {
		await setup([daytime, overnight]);

		await expect.element(card(0)).toHaveTextContent('Daytime 9.5 hours left 10.5 hours used 20 hours bought');
		await expect.element(card(1)).toHaveTextContent('Overnight 2 hours over 26 hours used 24 hours bought');
	});

	it('uses neither word where there is one rate', async () => {
		await setup([{ ...daytime, kind: 'any' }], 'unused');

		await expect.element(card(0)).toHaveTextContent(/^9.5 hours unused/);
	});
});
