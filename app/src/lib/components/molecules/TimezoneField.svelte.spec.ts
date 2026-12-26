import { render } from 'vitest-browser-svelte';
import { describe, expect, it } from 'vitest';
import { question } from '#testing/question.js';
import TimezoneField from './TimezoneField.svelte';

const QUESTION = 'What timezone does this Practice work in?';

interface SetupOptions {
	value?: string;
	error?: string;
}

async function setup({ value = '', error }: SetupOptions = {}) {
	await render(TimezoneField, { value, hint: 'Decides which day a Visit falls on', error });
}

describe('TimezoneField', () => {
	it('asks the question with its hint beneath, and the seven US zones with nothing chosen', async () => {
		await setup();

		await expect.element(question(QUESTION).group).toHaveAccessibleDescription('Decides which day a Visit falls on');
		expect(question(QUESTION).answers()).toHaveLength(7);
		expect(question(QUESTION).value()).toBe('');
	});

	it('adds a stored zone outside the seven, labeled for a person', async () => {
		await setup({ value: 'America/Indiana/Indianapolis' });

		expect(question(QUESTION).value()).toBe('America/Indiana/Indianapolis');
		expect(question(QUESTION).answers()).toHaveLength(8);
	});

	it('changes the value to the zone chosen, found by a word of it', async () => {
		await setup();

		await question(QUESTION).choose('Hawaii time (Honolulu)');

		await expect.poll(() => question(QUESTION).value()).toBe('Pacific/Honolulu');
	});

	it('says what is wrong beside the question', async () => {
		await setup({ error: 'Choose a timezone' });

		await expect.element(question(QUESTION).group).toHaveAccessibleDescription(/Choose a timezone/);
	});
});
