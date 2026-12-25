import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { readTerms, termsProblems } from '#lib/contractProse.js';
import { topicsFor, type CareSold } from '#lib/contractTopics.js';
import ContractTermsStart from './ContractTermsStart.svelte';

const TOPICS = topicsFor('birth');
const press = (name: string) => page.getByRole('button', { name }).click();
const topic = (name: string) => page.getByRole('checkbox', { name, exact: true });
const careOption = (name: string) => page.getByRole('radio', { name });

async function open(sold?: CareSold) {
	const onDone = vi.fn();
	await render(ContractTermsStart, { practiceName: 'Riverside Doulas', sold, onDone });
	return { onDone, terms: () => readTerms(onDone.mock.lastCall![0] as string) };
}

async function setup(sold: CareSold = 'birth') {
	const opened = await open(sold);
	await press('Continue');
	return opened;
}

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
		const { onDone } = await open('birth');
		await press('Use the starting terms');

		expect(onDone).toHaveBeenCalledExactlyOnceWith(undefined, 'birth');
	});

	it('asks what care is offered where no Rate says, and needs an answer', async () => {
		await open();
		await press('Continue');
		await expect.element(page.getByRole('alert')).toHaveTextContent('Pick one');

		await careOption('Both').click();
		await press('Continue');

		await expect.element(topic('On call')).toBeChecked();
		await expect.element(topic('Shifts')).toBeChecked();
	});

	it('drafts terms for postpartum care by the hour with nothing written but the numbers (#4625)', async () => {
		const { onDone, terms } = await setup('postpartum');
		await expect.element(topic('Shifts')).toBeChecked();
		expect(topic('On call').query()).toBeNull();
		await press('Continue');
		for (const [label, answer] of [
			['Due when the Client signs', '$400'],
			['Days to pay each Invoice', '7'],
			['Shortest shift, in hours', '4'],
			['Hours of notice to change a shift', '24'],
			['Days of notice to cancel', '14']
		] as const) {
			await page.getByLabelText(label).fill(answer);
		}
		await press('Make my Contract');

		expect(termsProblems(terms())).toEqual([]);
		expect(onDone.mock.lastCall![1]).toBe('postpartum');
	});

	it('goes back to the care, and offers what fits another answer', async () => {
		await setup('postpartum');
		await press('Back');
		await expect.element(careOption('Postpartum care')).toBeChecked();
		await careOption('Births').click();
		await press('Continue');

		await expect.element(topic('On call')).toBeChecked();
		expect(topic('Shifts').query()).toBeNull();
	});
});
