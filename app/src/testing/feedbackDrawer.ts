import { page } from 'vitest/browser';
import { expect, vi } from 'vitest';
import type { ClientInput } from '#lib/feedback.js';
import { RefusalError } from '#lib/formErrors.js';

export async function sendNotWorkingFeedback(openDrawer: () => Promise<void>) {
	await openDrawer();
	await page.getByLabelText("Something isn't working").click();
	await page.getByRole('button', { name: 'Send feedback' }).click();
}

/**
Sends "Something is not working" and expects what a send leaves behind: `onSend` called once with that input, and `message` shown and focused in the drawer, in place of the form.
*/
export async function expectNoticeAfterSend(
	setup: (options: { email: string; onSend: (input: ClientInput) => Promise<void> }) => Promise<unknown>,
	openDrawer: () => Promise<void>,
	email: string,
	message: string
) {
	const onSend = vi.fn<(input: ClientInput) => Promise<void>>().mockResolvedValue(undefined);
	await setup({ email, onSend });

	await sendNotWorkingFeedback(openDrawer);

	await expect.poll(() => onSend.mock.calls.length).toBe(1);
	const [sent] = onSend.mock.calls;
	expect(sent?.[0]).toMatchObject({ kind: 'not_working', text: '' });

	const notice = page.getByRole('dialog').getByRole('status');
	await expect.element(notice).toHaveTextContent(message);
	await expect.element(notice).toHaveFocus();
	await expect.element(page.getByRole('button', { name: 'Send feedback' })).not.toBeInTheDocument();
}

export async function expectNoRoleLine(openDrawer: () => Promise<void>) {
	await openDrawer();
	await page.getByText('What else we send with your feedback').click();
	expect(page.getByText('your role and Practice', { exact: false }).elements()).toHaveLength(0);
}

export async function expectNoEmailClause(
	setup: (options: { email: string; onSend: (input: ClientInput) => Promise<void> }) => Promise<unknown>,
	openDrawer: () => Promise<void>
) {
	const onSend = vi.fn<(input: ClientInput) => Promise<void>>().mockResolvedValue(undefined);
	await setup({ email: '', onSend });

	await sendNotWorkingFeedback(openDrawer);

	await expect.element(page.getByText('Feedback sent. Thank you.', { exact: true })).toBeVisible();
}

const REFUSED_TEXT = 'There is a problem with the service. Try again in a few minutes.';
const KEPT_TEXT = 'Kept on a refusal.';

async function sendRefusedFeedback(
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

export async function expectRefusalKeepsDrawer(
	setup: (options: { onSend: () => Promise<void> }) => Promise<unknown>,
	openDrawer: () => Promise<void>,
	dialogName: string
) {
	await sendRefusedFeedback(setup, openDrawer);

	await expect.element(page.getByText(REFUSED_TEXT)).toBeVisible();
	await expect.element(page.getByRole('dialog', { name: dialogName })).toBeVisible();
	await expect.element(page.getByLabelText('Tell us more')).toHaveValue(KEPT_TEXT);
}
