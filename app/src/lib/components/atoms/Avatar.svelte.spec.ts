import '#lib/styles/app.css';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Avatar, { initialsOf } from './Avatar.svelte';

const backgroundOf = (container: HTMLElement) =>
	getComputedStyle(container.querySelector('.avatar')!).backgroundColor;

async function setup({ firstName = 'Mark', lastName = 'Goho' }: { firstName?: string; lastName?: string } = {}) {
	await render(Avatar, { firstName, lastName });
}

describe('initialsOf', () => {
	it.each([
		['two names', 'Mark', 'Goho', 'MG'],
		['one name only', 'Prince', '', 'P'],
		['one name only, last name left out', 'Prince', undefined, 'P'],
		// No split on white space (#1537): "Mary Anne" is one first name, so
		// the initials are M and S, never M, A and S.
		['a first name of two words', 'Mary Anne', 'Smith', 'MS'],
		['a last name of several words', 'Lena', 'de la Cruz', 'LD'],
		['lower-case names', 'dee', 'marchetti', 'DM'],
		['extra whitespace', '  Tasha ', ' Bell  ', 'TB'],
		['no name at all', '', '', '']
	])('takes %s to %s', (_case, firstName, lastName, expected) => {
		expect(initialsOf(firstName, lastName)).toBe(expected);
	});
});

describe('Avatar', () => {
	it('shows the initials', async () => {
		await setup();

		await expect.element(page.getByText('MG')).toBeVisible();
	});

	/*
	 * The circle never carries the identity on its own: it sits inside a
	 * control that names the person in real text, so announcing two initials
	 * as well would repeat a worse version of the same fact.
	 */
	it('shows one letter for a person known by one name', async () => {
		await render(Avatar, { firstName: 'Prince' });

		await expect.element(page.getByText('P', { exact: true })).toBeVisible();
	});

	it('takes its hue from the person id, and the same id twice gives the same color', async () => {
		const first = await render(Avatar, { firstName: 'Mark', lastName: 'Goho', personId: 'priya' });
		const second = await render(Avatar, { firstName: 'Priya', lastName: 'Raman', personId: 'priya' });

		expect(backgroundOf(first.container)).toBe(backgroundOf(second.container));
	});

	it('is neutral with no person id, and a person id is what colors it', async () => {
		const neutral = await render(Avatar, { firstName: 'Mark', lastName: 'Goho' });
		const colors = await Promise.all(
			['a', 'b', 'c', 'e', 'priya'].map((personId) =>
				render(Avatar, { firstName: 'Mark', lastName: 'Goho', personId })
			)
		);

		const distinct = new Set(colors.map(({ container }) => backgroundOf(container)));
		expect(distinct.size).toBe(5);
		expect(distinct.has(backgroundOf(neutral.container))).toBe(false);
	});

	it.each([
		['xs', 26],
		['sm', 34],
		['md', 40],
		['lg', 52],
		['xl', 64]
	] as const)('draws size %s at %s px', async (size, pixels) => {
		const { container } = await render(Avatar, { firstName: 'Mark', lastName: 'Goho', size });

		const box = container.querySelector('.avatar')!.getBoundingClientRect();
		expect(box.width).toBe(pixels);
		expect(box.height).toBe(pixels);
	});

	it('keeps its letters at the 16px floor in the smallest circle', async () => {
		const { container } = await render(Avatar, { firstName: 'Mark', lastName: 'Goho', size: 'xs' });

		const fontSize = Number(getComputedStyle(container.querySelector('.avatar')!).fontSize.replace('px', ''));
		expect(fontSize).toBeGreaterThanOrEqual(16);
	});

	it('is hidden from assistive technology', async () => {
		await setup();

		await expect.element(page.getByText('MG')).toHaveAttribute('aria-hidden', 'true');
	});
});
