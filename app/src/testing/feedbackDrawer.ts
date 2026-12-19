import { page } from 'vitest/browser';
import { vi } from 'vitest';
import { RefusalError } from '#lib/formErrors.js';

export async function sendNotWorkingFeedback(openDrawer: () => Promise<void>) {
	await openDrawer();
	await page.getByLabelText('Something is not working').click();
	await page.getByRole('button', { name: 'Send feedback' }).click();
}

export const REFUSED_TEXT = 'There is a problem with the service. Try again in a few minutes.';
export const KEPT_TEXT = 'Kept on a refusal.';

export async function sendRefusedFeedback(
	setup: (options: { onSend: () => Promise<void> }) => Promise<unknown>,
	openDrawer: () => Promise<void>
) {
	const onSend = vi.fn().mockRejectedValue(new RefusalError(REFUSED_TEXT));
	await setup({ onSend });

	await openDrawer();
	await page.getByLabelText('An idea or a request').click();
	await page.getByLabelText('Tell us more').fill(KEPT_TEXT);
	await page.getByRole('button', { name: 'Send feedback' }).click();
}
