import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import AvailableOfferActs from './AvailableOfferActs.svelte';
import type { Offer } from '#lib/offer.js';

const offer: Offer = {
	offerId: 'offer-1',
	state: 'available',
	clientFirstInitial: 'H',
	clientArea: 'Brighton',
	dueDate: '2027-03-14',
	employmentType: 'contractor',
	offeredAt: '2026-12-23T15:00:00Z',
	expiresAt: '2027-01-09T05:00:00Z',
	getsWork: 'family_pick',
	familyDecidesBy: '2027-01-08',
	availableOn: '2026-12-24',
	isFamilyPick: false,
	isShown: false
};

async function setup(overrides: Partial<Offer> = {}, acts: { onBook?: () => Promise<void>; onShow?: () => Promise<void> } = {}) {
	const spies = {
		onBook: vi.fn(acts.onBook ?? (async () => {})),
		onShow: vi.fn<(isShown: boolean) => Promise<void>>(acts.onShow ?? (async () => {})),
		onFamilyMet: vi.fn(async () => {}),
		onWithdraw: vi.fn()
	};
	await render(AvailableOfferActs, { offer: { ...offer, ...overrides }, name: 'Lena Vasquez', isPrimary: true, ...spies });
	return spies;
}

const button = (name: string) => page.getByRole('button', { name, exact: true });

describe('AvailableOfferActs', () => {
	it('books in one press, with no question', async () => {
		const { onBook } = await setup();
		await expect.element(button('Book Lena Vasquez')).toHaveTextContent('Book Lena');
		await button('Book Lena Vasquez').click();
		expect(onBook).toHaveBeenCalledOnce();
		expect(page.getByRole('dialog').elements()).toHaveLength(0);
	});

	it.each([
		['the refusal', new Error('This Doula is not available.'), 'This Doula is not available.'],
		['a fallback', 'boom', "We couldn't book this Doula. Try again."]
	])('says %s when the booking fails', async (_name, cause, words) => {
		await setup({}, { onBook: vi.fn().mockRejectedValue(cause) });
		await button('Book Lena Vasquez').click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(words);
	});

	it.each([
		[false, 'Show to the family: Lena Vasquez', 'Lena Vasquez shown to the family'],
		[true, 'Stop showing Lena Vasquez to the family', 'Lena Vasquez not shown to the family']
	])('changes whether the family sees the Doula (shown: %s)', async (isShown, name, said) => {
		const { onShow } = await setup({ isShown });
		await button(name).click();
		expect(onShow).toHaveBeenCalledWith(!isShown);
		await expect.element(page.getByRole('status')).toHaveTextContent(said);
	});

	it.each([
		['the refusal', new Error('This Doula is not available.'), 'This Doula is not available.'],
		['a fallback', 'boom', "We couldn't change who the family sees. Try again."]
	])('says %s when the change to who the family sees fails', async (_name, cause, words) => {
		await setup({}, { onShow: vi.fn().mockRejectedValue(cause) });
		await button('Show to the family: Lena Vasquez').click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(words);
	});

	it('records the day the family met the Doula, and returns focus', async () => {
		const { onFamilyMet } = await setup();
		await button('Family met Lena Vasquez').click();
		await button('Save').click();
		await expect.element(page.getByText('Enter the date the family met Lena')).toBeVisible();
		await page.getByLabelText('Date the family met Lena').fill('2027-01-04');
		await button('Save').click();
		await expect.element(button('Family met Lena Vasquez')).toHaveFocus();
		expect(onFamilyMet).toHaveBeenCalledWith('2027-01-04');
	});

	it('changes a day already recorded, and clears it', async () => {
		const { onFamilyMet } = await setup({ familyMetOn: '2027-01-04' });
		await button('Change the date the family met Lena Vasquez').click();
		await expect.element(page.getByLabelText('Date the family met Lena')).toHaveValue('2027-01-04');
		await page.getByLabelText('Date the family met Lena').fill('');
		await button('Save').click();
		await vi.waitFor(() => expect(onFamilyMet).toHaveBeenCalledWith(''));
	});

	it('hands Withdraw to the caller', async () => {
		const { onWithdraw } = await setup();
		await button('Withdraw the Offer to Lena Vasquez').click();
		expect(onWithdraw).toHaveBeenCalled();
	});
});
