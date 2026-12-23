import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SetByPractice from './SetByPractice.svelte';

describe('SetByPractice', () => {
	it('says which Practice set this', async () => {
		await render(SetByPractice, { practiceName: 'Riverside Doula Collective' });

		await expect.element(page.getByText('Set by Riverside Doula Collective')).toBeVisible();
	});
});
