import { page } from 'vitest/browser';

/**
Presses Cancel on a payment form, the same on all three forms (record, refund,
reverse); the spec asserts it was handed to `onCancel`.
*/
export async function pressCancel() {
	await page.getByRole('button', { name: 'Cancel' }).click();
}
