import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { EVERY_DOULA } from '../../doulaNarrowing.js';
import DoulaFilter from './DoulaFilter.svelte';

const owner = { roles: ['owner', 'doula'], isContractor: false, staffId: 'staff-1', hasOtherDoulas: true, hasMultipleDoulas: true };
const doulas = [
	{ value: 'staff-1', label: 'Renata Alvarez' },
	{ value: 'staff-2', label: 'Priya Raman' }
];

async function setup(over: { session?: object; narrowing?: { isMine: boolean; doula: string }; isRosterLanded?: boolean; label?: string; canPickMatch?: boolean; isYouOffered?: boolean } = {}) {
	const onChoose = vi.fn();
	await render(DoulaFilter, {
		session: { ...owner, ...over.session },
		doulas: over.isRosterLanded === false ? [] : doulas,
		isRosterLanded: over.isRosterLanded ?? true,
		narrowing: over.narrowing ?? EVERY_DOULA,
		label: 'label' in over ? over.label : 'Which Invoices',
		canPickMatch: over.canPickMatch,
		isYouOffered: over.isYouOffered,
		hrefOf: ({ isMine, doula }: { isMine: boolean; doula: string }) => `#${isMine ? 'mine' : doula}`,
		onChoose
	});
	return { onChoose, box: (name: string) => page.getByRole('checkbox', { name }), select: page.getByRole('combobox', { name: 'Doula' }) };
}

describe('DoulaFilter', () => {
	it('offers the reader and the others, and either or both of them', async () => {
		const { onChoose, box } = await setup({ narrowing: { isMine: false, doula: 'staff-2' } });

		await expect.element(page.getByRole('group', { name: 'Which Invoices' })).toBeVisible();
		await expect.element(box('Priya Raman')).toBeChecked();
		await expect.element(box('Priya Raman')).toHaveAttribute('href', '#');
		await box('You').click();
		expect(onChoose).toHaveBeenLastCalledWith({ isMine: false, doula: 'staff-2,staff-1' });
	});

	it('says the reader alone as their own', async () => {
		const { onChoose, box } = await setup();

		await expect.element(box('You')).toHaveAttribute('href', '#mine');
		await box('You').click();
		expect(onChoose).toHaveBeenLastCalledWith({ isMine: true, doula: '' });
	});

	it('shows the reader as "You" where the list is their own', async () => {
		const { box } = await setup({ narrowing: { isMine: true, doula: '' } });

		await expect.element(box('You')).toBeChecked();
	});

	it('waits, holding its place, until the roster lands', async () => {
		const { select } = await setup({ isRosterLanded: false, narrowing: { isMine: false, doula: 'staff-2' } });

		await expect.element(select).toBeDisabled();
		await expect.element(select).toHaveValue('staff-2');
	});

	it('offers an employed Doula their own alone', async () => {
		await setup({ session: { roles: ['doula'] } });

		await expect.element(page.getByRole('checkbox')).toHaveLength(1);
	});

	it('has no group of its own where the row around it is one', async () => {
		const { box } = await setup({ label: undefined });

		await expect.element(box('You')).toBeVisible();
		await expect.element(page.getByRole('group')).not.toBeInTheDocument();
	});

	it('names the reader before the roster lands', async () => {
		const { select } = await setup({ isRosterLanded: false, narrowing: { isMine: false, doula: 'staff-1' } });

		await expect.element(select).toHaveDisplayValue('You');
	});

	it('leaves out "You" where the list can match none of the reader\'s own', async () => {
		const { box } = await setup({ session: { staffId: 'staff-9' }, isYouOffered: false });

		await expect.element(box('Renata Alvarez')).toBeVisible();
		await expect.element(box('You')).not.toBeInTheDocument();
	});

	it('is not drawn where no pick can match, until one is on', async () => {
		const none = await setup({ canPickMatch: false, isYouOffered: false });
		await expect.element(none.box('Priya Raman')).not.toBeInTheDocument();

		const applied = await setup({ canPickMatch: false, isYouOffered: false, narrowing: { isMine: false, doula: 'staff-2' } });
		await expect.element(applied.box('Priya Raman')).toBeChecked();
	});

	it('lets a Doula the roster does not name be switched off', async () => {
		const { onChoose, box } = await setup({ narrowing: { isMine: false, doula: 'staff-gone' } });

		await box('Another Doula').click();
		expect(onChoose).toHaveBeenLastCalledWith({ isMine: false, doula: '' });
	});

	it('is not drawn where there is no choice', async () => {
		const { box } = await setup({ session: { hasOtherDoulas: false, hasMultipleDoulas: false } });

		await expect.element(box('You')).not.toBeInTheDocument();
	});
});
