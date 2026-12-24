import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { readTerms } from '#lib/contractProse.js';
import { TOPICS } from '#lib/contractTopics.js';
import ContractTermsStart from './ContractTermsStart.svelte';

async function setup() {
	const onDone = vi.fn();
	await render(ContractTermsStart, { practiceName: 'Riverside Doulas', onDone });
	return { onDone, terms: () => readTerms(onDone.mock.lastCall![0] as string) };
}

const press = (name: string) => page.getByRole('button', { name }).click();
const topic = (name: string) => page.getByRole('checkbox', { name, exact: true });

async function pickOnly(...titles: string[]) {
	for (const { title } of TOPICS) {
		const isPicked = (topic(title).element() as HTMLInputElement).checked;
		if (isPicked !== titles.includes(title)) await topic(title).click();
	}
}

describe('ContractTermsStart.svelte', () => {
	it('opens on what most contracts cover, each read with example numbers', async () => {
		await setup();

		for (const { title, isUsual = false } of TOPICS) {
			expect((topic(title).element() as HTMLInputElement).checked).toBe(isUsual);
		}
		await expect.element(page.getByText('The price is $2,400.00. • $400 is due when you sign')).toBeVisible();
		await expect.element(page.getByText('a backup doula from Riverside Doulas will come', { exact: false })).toBeVisible();
	});

	it('drafts the terms from the topics and the numbers, leaving a blank where there was no answer', async () => {
		const { terms } = await setup();
		await pickOnly('Paying');
		await press('Continue');
		await expect.element(page.getByRole('heading', { name: 'Your numbers' })).toHaveFocus();

		await page.getByLabelText('Due when the Client signs').fill('$500');
		await press('Make my Contract');

		expect(terms().sections.map(({ title }) => title)).toEqual(['Dates of care', 'Paying', 'Signing']);
		expect(terms().sections[1]!.text).toContain('• $500 is due when you sign\n• The rest is due by [due weeks] weeks');
	});

	it('goes back to the topics with what was picked', async () => {
		await setup();
		await pickOnly('Paying', 'Photos');
		await press('Continue');
		await press('Back');

		await expect.element(topic('Photos')).toBeChecked();
		await expect.element(topic('Canceling')).not.toBeChecked();
	});

	it('asks for no numbers where the topics have none', async () => {
		const { terms } = await setup();
		await pickOnly('Photos');
		await press('Continue');

		expect(terms().sections.map(({ title }) => title)).toEqual(['Dates of care', 'Price', 'Photos', 'Signing']);
	});

	it('asks for at least one topic', async () => {
		const { onDone } = await setup();
		await pickOnly();
		await press('Continue');

		await expect.element(page.getByRole('alert')).toHaveTextContent('Pick at least one');
		expect(onDone).not.toHaveBeenCalled();
	});

	it('keeps the starting terms', async () => {
		const { onDone } = await setup();
		await press('Use the starting terms');

		expect(onDone).toHaveBeenCalledExactlyOnceWith();
	});
});
