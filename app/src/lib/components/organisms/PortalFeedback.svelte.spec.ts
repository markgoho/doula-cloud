import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { KEPT_TEXT, REFUSED_TEXT, sendNotWorkingFeedback, sendRefusedFeedback } from '#testing/feedbackDrawer.js';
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

// jscpd:ignore-start -- the import and mock preamble that specs of this kind share
	it('omits the role line when there is no single Practice', async () => {
		await setup();

		await openDrawer();
		await page.getByText('What else we send with your feedback').click();

		expect(page.getByText('your role and Practice', { exact: false }).elements()).toHaveLength(0);
	});

	it('calls onSend with the form input, closes the drawer, and shows a focused Notice naming the sender', async () => {
		const onSend = vi.fn<Properties['onSend']>().mockResolvedValue(undefined);
		const { container } = await setup({ email: 'alex.rivera@example.com', onSend });
// jscpd:ignore-end

		await sendNotWorkingFeedback(openDrawer);

		await expect.poll(() => onSend.mock.calls.length).toBe(1);
		const [firstCall] = onSend.mock.calls;
		expect(firstCall?.[0]).toMatchObject({ kind: 'not_working', text: '' });

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		const message =
			'Feedback sent. Thank you. If a reply would help, the DoulaCloud team will email you at alex.rivera@example.com.';
		await expect.element(page.getByText(message)).toBeVisible();
		// The focused element is the Notice's own wrapper (`.notice`,
		// tabindex="-1"), not the <p role="status"> text inside it -- no
		// accessible role names that wrapper, so this is the querySelector
		// exception for a deliberately non-accessible element, matching
		// StaffFeedback's own spec.
		expect(document.activeElement).toBe(container.querySelector('.notice'));
	});

	// `email` comes off a separate, best-effort session read the host
	// layout runs (`GET /api/portal/session`) -- a failed read leaves it
	// empty, and "will email you at ." is a broken sentence rather than a
	// graceful degradation.
	it('drops the "will email you at" clause when no sign-in address is known', async () => {
		const onSend = vi.fn<Properties['onSend']>().mockResolvedValue(undefined);
		await setup({ email: '', onSend });

		await sendNotWorkingFeedback(openDrawer);

		await expect.element(page.getByText('Feedback sent. Thank you.', { exact: true })).toBeVisible();
	});

	it('keeps the drawer open and shows the refusal when the send fails', async () => {
		await sendRefusedFeedback(setup, openDrawer);

		await expect.element(page.getByText(REFUSED_TEXT)).toBeVisible();
		await expect.element(page.getByRole('dialog', { name: 'Send feedback about this portal' })).toBeVisible();
		await expect.element(page.getByLabelText('Tell us more')).toHaveValue(KEPT_TEXT);
	});
});
