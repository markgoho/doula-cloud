import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { KEPT_TEXT, REFUSED_TEXT, sendNotWorkingFeedback, sendRefusedFeedback } from '#testing/feedbackDrawer.js';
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

// jscpd:ignore-start -- the import and mock preamble that specs of this kind share
	it('omits the role line under /account, where no Practice is given', async () => {
		await setup();

		await openDrawer();
		await page.getByText('What else we send with your feedback').click();

		expect(page.getByText('your role and Practice', { exact: false }).elements()).toHaveLength(0);
	});

	it('calls onSend with the form input, closes the drawer, and shows a focused Notice naming the sender', async () => {
		const onSend = vi.fn<Properties['onSend']>().mockResolvedValue(undefined);
		const { container } = await setup({ email: 'jordan@fingerlakesbirth.example', onSend });
// jscpd:ignore-end

		await sendNotWorkingFeedback(openDrawer);

		await expect.poll(() => onSend.mock.calls.length).toBe(1);
		const [sent] = onSend.mock.calls;
		expect(sent?.[0]).toMatchObject({ kind: 'not_working', text: '' });

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		const message =
			'Feedback sent. Thank you. If a reply would help, Mark Goho, who builds DoulaCloud, will email you at jordan@fingerlakesbirth.example.';
		await expect.element(page.getByText(message)).toBeVisible();
		// The focused element is the Notice's own wrapper (`.notice`,
		// tabindex="-1"), not the <p role="status"> text inside it -- no
		// accessible role names that wrapper, so this is the querySelector
		// exception for a deliberately non-accessible element, not a
		// shortcut past an accessible query.
		expect(document.activeElement).toBe(container.querySelector('.notice'));
	});

	// #1528's own finding, shared here since feedbackSentNotice (#lib/
	// feedback.js) is now the one place both StaffFeedback and
	// PortalFeedback build this Notice: `email` comes off an async,
	// best-effort session read, so it can genuinely be empty.
	// jscpd:ignore-start -- a spec shape that repeats across specs; this change only awaits its render
	it('drops the "will email you at" clause when no email is known', async () => {
		const onSend = vi.fn<Properties['onSend']>().mockResolvedValue(undefined);
		await setup({ email: '', onSend });

		await sendNotWorkingFeedback(openDrawer);

		await expect.element(page.getByText('Feedback sent. Thank you.', { exact: true })).toBeVisible();
	});

	it('keeps the drawer open and shows the refusal when the send fails', async () => {
		await sendRefusedFeedback(setup, openDrawer);

		await expect.element(page.getByText(REFUSED_TEXT)).toBeVisible();
		await expect.element(page.getByRole('dialog', { name: 'Send feedback to DoulaCloud' })).toBeVisible();
	// jscpd:ignore-end
		await expect.element(page.getByLabelText('Tell us more')).toHaveValue(KEPT_TEXT);
	});
});
