import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { expectNoEmailClause, expectNoRoleLine, expectRefusalKeepsDrawer, expectNoticeAfterSend } from '#testing/feedbackDrawer.js';
import { componentOf } from '#testing/componentOf.js';
import StaffFeedback from './StaffFeedback.svelte';
import type { Properties } from './StaffFeedback.types.js';

type SetupOptions = Partial<Properties>;

const mounted: { feedback?: { open: () => void } } = {};

async function setup({
	email = 'jordan@fingerlakesbirth.example',
	onSend = vi.fn<Properties['onSend']>().mockResolvedValue(undefined),
	...rest
}: SetupOptions = {}) {
	const screen = await render(componentOf<Properties, { open: () => void }>(StaffFeedback), { email, onSend, ...rest });
	mounted.feedback = screen.component;
	return screen;
}

async function openDrawer() {
	mounted.feedback?.open();
}

describe('StaffFeedback', () => {
	it('draws no bar of its own', async () => {
		await setup();

		await expect.element(page.getByText('Pilot', { exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /Tell us what you think/ })).not.toBeInTheDocument();
	});

	it('opens the drawer to its heading and intro when the host calls open()', async () => {
		await setup();

		await openDrawer();

		await expect.element(page.getByRole('dialog', { name: 'Send feedback to DoulaCloud' })).toBeVisible();
		await expect
			.element(
				page.getByText(
					'The DoulaCloud team reads every piece of feedback during the pilot. It is how we decide what to fix first.'
				)
			)
			.toBeVisible();
	});

	it('lists the role and Practice line once both are given', async () => {
		await setup({ practiceName: 'Finger Lakes Birth Collective', roles: ['owner'] });

		await openDrawer();
		await page.getByText('What else we send with your feedback').click();

		await expect
			.element(page.getByText('your role and Practice: Owner, Finger Lakes Birth Collective'))
			.toBeVisible();
	});

	it('omits the role line under /account, where no Practice is given', async () => {
		await setup();

		await expectNoRoleLine(openDrawer);
	});

	it('calls onSend with the form input, closes the drawer, and shows a focused Notice naming the sender', async () => {
		await expectNoticeAfterSend(
			setup,
			openDrawer,
			'jordan@fingerlakesbirth.example',
			'Feedback sent. Thank you. If a reply would help, Mark Goho, who builds DoulaCloud, will email you at jordan@fingerlakesbirth.example.'
		);
	});

	// #1528's own finding, shared here since feedbackSentNotice (#lib/
	// feedback.js) is now the one place both StaffFeedback and
	// PortalFeedback build this Notice: `email` comes off an async,
	// best-effort session read, so it can genuinely be empty.
	it('drops the "will email you at" clause when no email is known', async () => {
		await expectNoEmailClause(setup, openDrawer);
	});

	it('keeps the drawer open and shows the refusal when the send fails', async () => {
		await expectRefusalKeepsDrawer(setup, openDrawer, 'Send feedback to DoulaCloud');
	});
});
