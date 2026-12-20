import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { expectNoEmailClause, expectNoRoleLine, expectRefusalKeepsDrawer, expectNoticeAfterSend } from '#testing/feedbackDrawer.js';
import { componentOf } from '#testing/componentOf.js';
import PortalFeedback from './PortalFeedback.svelte';
import type { Properties } from './PortalFeedback.types.js';

const mounted: { feedback?: { open: () => void } } = {};

type SetupOptions = Partial<Properties>;

async function setup({
	email = 'alex.rivera@example.com',
	onSend = vi.fn<Properties['onSend']>().mockResolvedValue(undefined),
	...rest
}: SetupOptions = {}) {
	const screen = await render(componentOf<Properties, { open: () => void }>(PortalFeedback), { email, onSend, ...rest });
	mounted.feedback = screen.component;
	return screen;
}

async function openDrawer() {
	mounted.feedback?.open();
}

describe('PortalFeedback', () => {
	it('draws no bar of its own', async () => {
		await setup();

		await expect.element(page.getByText('This care portal is new.', { exact: false })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /Tell us what/ })).not.toBeInTheDocument();
	});

	it('opens the drawer to its heading and, with a Practice known, its intro and destination', async () => {
		await setup({ practiceName: 'Finger Lakes Birth Collective' });

		await openDrawer();

		await expect.element(page.getByRole('dialog', { name: 'Send feedback about this portal' })).toBeVisible();
		await expect
			.element(
				page.getByText(
					'Finger Lakes Birth Collective uses DoulaCloud to run this portal. The DoulaCloud team reads every piece of feedback.'
				)
			)
			.toBeVisible();
		await expect
			.element(
				page.getByText(
					'This goes to the DoulaCloud team, not to Finger Lakes Birth Collective. For anything about your care, message your doula.'
				)
			)
			.toBeVisible();
	});

	it('names "your doula\'s Practice" when the screen has no single Practice to name', async () => {
		await setup();

		await openDrawer();

		await expect
			.element(
				page.getByText(
					"Your doula's Practice uses DoulaCloud to run this portal. The DoulaCloud team reads every piece of feedback."
				)
			)
			.toBeVisible();
		await expect
			.element(
				page.getByText(
					"This goes to the DoulaCloud team, not to your doula's Practice. For anything about your care, message your doula."
				)
			)
			.toBeVisible();
	});

	it('lists "Client, {Practice name}" once a Practice is known', async () => {
		await setup({ practiceName: 'Finger Lakes Birth Collective' });

		await openDrawer();
		await page.getByText('What else we send with your feedback').click();

		await expect
			.element(page.getByText('your role and Practice: Client, Finger Lakes Birth Collective'))
			.toBeVisible();
	});

	it('omits the role line when there is no single Practice', async () => {
		await setup();

		await expectNoRoleLine(openDrawer);
	});

	it('calls onSend with the form input, closes the drawer, and shows a focused Notice naming the sender', async () => {
		await expectNoticeAfterSend(
			setup,
			openDrawer,
			'alex.rivera@example.com',
			'Feedback sent. Thank you. If a reply would help, the DoulaCloud team will email you at alex.rivera@example.com.'
		);
	});

	// `email` comes off a separate, best-effort session read the host
	// layout runs (`GET /api/portal/session`) -- a failed read leaves it
	// empty, and "will email you at ." is a broken sentence rather than a
	// graceful degradation.
	it('drops the "will email you at" clause when no sign-in address is known', async () => {
		await expectNoEmailClause(setup, openDrawer);
	});

	it('keeps the drawer open and shows the refusal when the send fails', async () => {
		await expectRefusalKeepsDrawer(setup, openDrawer, 'Send feedback about this portal');
	});
});
