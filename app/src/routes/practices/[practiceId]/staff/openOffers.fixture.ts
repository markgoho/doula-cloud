import { page as testPage } from 'vitest/browser';
import { expect } from 'vitest';
import type { StaffauthOpenOfferResponse } from '#lib/bff.generated.js';
import { roleLabel } from '#lib/roles.js';

const refusal = 'Withdraw the open Offers before you take away the Doula role';

export const openOffers: StaffauthOpenOfferResponse = {
	code: 'OFFER_STILL_OPEN',
	message: `${refusal}.`,
	details: { roles: refusal },
	conflict: {
		offers: [
			{ offerId: 'offer-1', engagementId: 'engagement-1', engagementKind: 'birth', clientName: 'Millie Boyd' },
			{ offerId: 'offer-2', engagementId: 'engagement-2', engagementKind: 'postpartum', clientName: 'Dana Pruitt' }
		]
	}
};

/**
 * The same refusal as a dialog's act gets it: about no field, in `message`'s
 * words.
 */
export const heldBy = (message: string): StaffauthOpenOfferResponse => ({ ...openOffers, message, details: undefined });

/**
 * Reads the refusal and its two links inside the open dialog, which still
 * fits a phone without scrolling.
 */
export async function expectOpenOffersInDialog(message: string) {
	await testPage.viewport(320, 568);
	const dialog = testPage.getByRole('dialog');
	await expect.element(dialog.getByText(message)).toBeVisible();
	await expect
		.element(dialog.getByRole('link', { name: 'Millie Boyd, Birth' }))
		.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#offers');
	await expect
		.element(dialog.getByRole('link', { name: 'Dana Pruitt, Postpartum' }))
		.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-2#offers');
	const frame = dialog.element().getBoundingClientRect();
	expect(frame.height).toBeLessThanOrEqual(568);
	expect(frame.top).toBeGreaterThanOrEqual(0);
	expect(frame.bottom).toBeLessThanOrEqual(568);
}

/**
 * Changes a Doula to an Admin, and reads the refusal at the roles question
 * whose first box is `firstRoleId`.
 */
export async function expectOpenOffersRefusal(firstRoleId: string) {
	await testPage.getByRole('checkbox', { name: roleLabel('admin') }).click();
	await testPage.getByRole('checkbox', { name: roleLabel('doula') }).click();
	await testPage.getByRole('button', { name: 'Save' }).click();

	await expect.element(testPage.getByRole('link', { name: refusal })).toHaveAttribute('href', `#${firstRoleId}`);
	await expect.element(testPage.getByRole('alert').filter({ hasText: refusal }).last()).toBeVisible();
	await expect
		.element(testPage.getByRole('link', { name: 'Millie Boyd, Birth' }))
		.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#offers');
	await expect
		.element(testPage.getByRole('link', { name: 'Dana Pruitt, Postpartum' }))
		.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-2#offers');
}
