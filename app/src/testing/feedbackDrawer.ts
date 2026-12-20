import { page } from 'vitest/browser';
import { expect, vi } from 'vitest';
import type { ClientInput } from '#lib/feedback.js';
import { RefusalError } from '#lib/formErrors.js';

export async function sendNotWorkingFeedback(openDrawer: () => Promise<void>) {
	await openDrawer();
	await page.getByLabelText('Something is not working').click();
	await page.getByRole('button', { name: 'Send feedback' }).click();
}

/**
Sends "Something is not working" and expects what a send leaves behind: `onSend` called once with that input, the drawer closed, `message` shown, and the Notice focused.
*/
export async function expectNoticeAfterSend(
	setup: (options: { email: string; onSend: (input: ClientInput) => Promise<void> }) => Promise<{ container: Element }>,
	openDrawer: () => Promise<void>,
	email: string,
	message: string
) {
	const onSend = vi.fn<(input: ClientInput) => Promise<void>>().mockResolvedValue(undefined);
	const { container } = await setup({ email, onSend });

	await sendNotWorkingFeedback(openDrawer);

	await expect.poll(() => onSend.mock.calls.length).toBe(1);
	const [sent] = onSend.mock.calls;
	expect(sent?.[0]).toMatchObject({ kind: 'not_working', text: '' });

	await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	await expect.element(page.getByText(message)).toBeVisible();
	// The focused element is the Notice's own wrapper (`.notice`,
	// tabindex="-1"), not the <p role="status"> text inside it -- no
	// accessible role names that wrapper, so this is the querySelector
	// exception for a deliberately non-accessible element, not a
	// shortcut past an accessible query.
	expect(document.activeElement).toBe(container.querySelector('.notice'));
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
