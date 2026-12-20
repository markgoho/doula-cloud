import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PracticeSwitcher from './PracticeSwitcher.svelte';
import type { PracticeOption } from './PracticeSwitcher.types.js';

const RIVERSIDE: PracticeOption = {
	practiceId: 'p1',
	practiceName: 'Riverside Doula Collective',
	roles: ['owner', 'admin'],
	employmentType: 'employee',
	href: '/practices/p1'
};

const FINGER_LAKES: PracticeOption = {
	practiceId: 'p2',
	practiceName: 'Finger Lakes Birth Support',
	roles: ['doula'],
	employmentType: 'contractor',
	href: '/practices/p2'
};

interface SetupOptions {
	practices?: PracticeOption[];
	currentPracticeId?: string;
}

async function setup({
	practices = [RIVERSIDE, FINGER_LAKES],
	currentPracticeId = 'p1'
}: SetupOptions = {}) {
	await render(PracticeSwitcher, { practices, currentPracticeId });
	return { trigger: page.getByRole('button', { name: /Riverside Doula Collective/ }) };
}

// `rolesLabel` itself now lives in `#lib/roles.js` and is tested there
// (#262); the switcher only spends it.

describe('PracticeSwitcher', () => {
	it('names the Practice a person is looking at', async () => {
		await setup();

		// `.first()`: the trigger names it, and so does its own row in the
		// panel below.
		await expect.element(page.getByText('Riverside Doula Collective').first()).toBeVisible();
	});

	it('lists one row per Membership, with the roles and employment type at each (#2266)', async () => {
		const { trigger } = await setup();

		await trigger.click();

		await expect
			.element(page.getByRole('link', { name: 'Finger Lakes Birth Support' }))
			.toHaveAttribute('href', '/practices/p2');
		await expect.element(page.getByText('Owner and Admin, as an employee')).toBeVisible();
		await expect.element(page.getByText('Doula, as a contractor')).toBeVisible();
	});

	// #2070: a hover on another Practice must not load its session, which
	// the BFF records as her last-used Practice. The preload attribute has
	// no accessible signal, so the link's own DOM ancestry is read.
	it('loads no Practice ahead of the click', async () => {
		const { trigger } = await setup();

		await trigger.click();

		const other = page.getByRole('link', { name: 'Finger Lakes Birth Support' }).element();
		expect(other.closest<HTMLElement>('[data-sveltekit-preload-data]')?.dataset.sveltekitPreloadData).toBe('false');
	});

	it('marks the current Practice', async () => {
		const { trigger } = await setup();

		await trigger.click();

		await expect
			.element(page.getByRole('link', { name: 'Riverside Doula Collective' }))
			.toHaveAttribute('aria-current', 'page');
	});

	// #2141: the Practice she is in heads the list, whatever order the
	// Memberships arrive in, and the others keep theirs.
	it('lists the current Practice first', async () => {
		const genesee = { ...FINGER_LAKES, practiceId: 'p3', practiceName: 'Genesee Valley Midwifery', href: '/practices/p3' };
		const { trigger } = await setup({ practices: [FINGER_LAKES, genesee, RIVERSIDE] });

		await trigger.click();

		expect(page.getByRole('link').elements().map((link) => link.getAttribute('href'))).toEqual([
			'/practices/p1',
			'/practices/p2',
			'/practices/p3'
		]);
	});

	// #2141: the roles line is part of the row a press lands on, and is
	// heard after the Practice's name rather than as part of it.
	it('makes the whole row, roles and all, the way to that Practice', async () => {
		const { trigger } = await setup();

		await trigger.click();

		const row = page.getByRole('link', { name: 'Finger Lakes Birth Support' });
		await expect.element(row).toHaveAccessibleDescription('Doula, as a contractor');
		expect(page.getByText('Doula, as a contractor', { exact: true }).element().closest('a')).toBe(row.element());
	});

	/*
	 * A person with one Membership still sees her Practice's name -- but a
	 * control that opens a list of one is a promise the product cannot keep,
	 * so the caret and the panel appear only at two or more.
	 */
	it('offers no menu when there is nowhere to switch to', async () => {
		await setup({ practices: [RIVERSIDE] });

		await expect.element(page.getByText('Riverside Doula Collective')).toBeVisible();
		await expect.element(page.getByRole('button')).not.toBeInTheDocument();
	});

	it('renders nothing at all before the Memberships arrive', async () => {
		await setup({ practices: [], currentPracticeId: 'p1' });

		await expect.element(page.getByText('Riverside Doula Collective')).not.toBeInTheDocument();
	});
});
