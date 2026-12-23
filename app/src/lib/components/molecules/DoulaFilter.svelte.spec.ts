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
		onChoose
	});
	return { onChoose, select: page.getByRole('combobox', { name: 'Doula' }) };
}

describe('DoulaFilter', () => {
	it('offers any Doula, the reader and the others, and says the one chosen', async () => {
		const { onChoose, select } = await setup();

		await expect.element(page.getByRole('group', { name: 'Which Invoices' })).toBeVisible();
		await expect.element(select).toHaveDisplayValue('Any Doula');
		await select.selectOptions('Priya Raman');
		expect(onChoose).toHaveBeenLastCalledWith({ isMine: false, doula: 'staff-2' });
		await select.selectOptions('You');
		expect(onChoose).toHaveBeenLastCalledWith({ isMine: true, doula: '' });
	});

	it('shows the reader as "You" where the list is their own', async () => {
		const { select } = await setup({ narrowing: { isMine: true, doula: '' } });

		await expect.element(select).toHaveDisplayValue('You');
	});

	it('waits, holding its place, until the roster lands', async () => {
		const { select } = await setup({ isRosterLanded: false, narrowing: { isMine: false, doula: 'staff-2' } });

		await expect.element(select).toBeDisabled();
		await expect.element(select).toHaveValue('staff-2');
	});

	it('offers an employed Doula the whole list and their own', async () => {
		const { select } = await setup({ session: { roles: ['doula'] } });

		await expect.element(select.getByRole('option')).toHaveLength(2);
	});

	it('is one control with no group of its own where the row around it is one', async () => {
		const { select } = await setup({ label: undefined });

		await expect.element(select).toBeVisible();
		await expect.element(page.getByRole('group')).not.toBeInTheDocument();
	});

	it('names the reader before the roster lands', async () => {
		const { select } = await setup({ isRosterLanded: false, narrowing: { isMine: false, doula: 'staff-1' } });

		await expect.element(select).toHaveDisplayValue('You');
	});

	it('leaves out "You" where the list can match none of the reader\'s own', async () => {
		const { select } = await setup({ session: { staffId: 'staff-9' }, isYouOffered: false });

		await expect.element(select).toHaveTextContent('Any DoulaRenata AlvarezPriya Raman');
	});

	it('is not drawn where no pick can match, until one is on or "You" can', async () => {
		const none = await setup({ canPickMatch: false, isYouOffered: false });
		await expect.element(none.select).not.toBeInTheDocument();

		const applied = await setup({ canPickMatch: false, isYouOffered: false, narrowing: { isMine: false, doula: 'staff-2' } });
		await expect.element(applied.select).toHaveDisplayValue('Priya Raman');
	});

	it('is not drawn where there is no choice', async () => {
		const { select } = await setup({ session: { hasOtherDoulas: false, hasMultipleDoulas: false } });

		await expect.element(select).not.toBeInTheDocument();
	});
});
