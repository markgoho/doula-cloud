import { page } from 'vitest/browser';
import { expect, type Mock } from 'vitest';

/**
Presses Cancel on a payment form and asserts it was handed to `onCancel`
once, the same on all three forms (record, refund, reverse).
*/
export async function expectCancelHandedOver(onCancel: Mock) {
	await page.getByRole('button', { name: 'Cancel' }).click();

	expect(onCancel).toHaveBeenCalledOnce();
}
