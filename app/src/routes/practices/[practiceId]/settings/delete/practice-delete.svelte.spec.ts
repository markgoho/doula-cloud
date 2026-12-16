import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toApiResponder, toPageState, type RouteFixture } from '../../../../routeFixture.js';
import { fixture, ownerWithoutSecondFactor } from './page.fixture.js';
// The stack's gap is a token, which exists only once the tokens load; the
// real app loads them in the root layout.
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession, apiBaseURL: () => 'https://api.example.test' }));

async function setup(subject: RouteFixture = fixture) {
	Object.assign(pageState, toPageState(subject));
	apiFetchWithSession.mockImplementation(toApiResponder(subject));
	await render(Page, {});
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('Delete-this-Practice settings screen, once deletion has started', () => {
	// The countdown is pending, so the badge is blue; amber is for what is owed
	// or needs someone to act.
	it('draws "Deletion pending" as the information badge', async () => {
		await setup({ ...fixture, respond: () => jsonResponse({ pending: true, hasUnsettledInvoices: false, finalizeAt: '2027-02-01T00:00:00Z' }) });

		await expect.element(testPage.getByText('Deletion pending')).toHaveClass('accent');
	});

	// The restore went through; only the re-read after it failed, and that
	// re-read used to replace the page and its notice with a load error.
	it('keeps the page and the restored notice when the re-read after restoring fails', async () => {
		let reads = 0;
		Object.assign(pageState, toPageState(fixture));
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
			if (init?.method === 'DELETE') return Promise.resolve(jsonResponse(undefined, 204));
			reads += 1;
			return Promise.resolve(
				reads === 1
					? jsonResponse({ pending: true, hasUnsettledInvoices: false, finalizeAt: '2027-02-01T00:00:00Z' })
					: jsonResponse({ message: 'Down' }, 503)
			);
		});
		await render(Page, {});

		await testPage.getByRole('button', { name: 'Restore this Practice' }).click();

		await expect.element(testPage.getByText('This Practice has been restored.')).toBeVisible();
		await expect.element(testPage.getByRole('alert')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Delete this Practice' })).toBeVisible();
	});
});

describe('Delete-this-Practice settings screen', () => {
	it('offers an Owner with a second factor the Delete button', async () => {
		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Delete this Practice' })).toBeVisible();
	});

	// #2029: GOV.UK's Warning text -- the consequence, and the export that
	// can be taken first, are said before the button, not only inside the
	// confirm dialog it opens.
	it('says what deleting does, and offers the export, before the button', async () => {
		await setup();

		const button = testPage.getByRole('button', { name: 'Delete this Practice' });
		await expect.element(button).toBeVisible();
		const warning = testPage.getByText(
			"Deleting starts a 30-day countdown. After it, every Client's records are erased and cannot be recovered."
		);
		await expect.element(warning).toBeVisible();
		const exportLink = testPage.getByRole('link', { name: "Download this Practice's data first" });
		await expect.element(exportLink).toHaveAttribute('href', 'https://api.example.test/api/practices/practice-1/export');
		expect(warning.element().getBoundingClientRect().top).toBeLessThan(button.element().getBoundingClientRect().top);
		expect(exportLink.element().getBoundingClientRect().top).toBeLessThan(button.element().getBoundingClientRect().top);
	});

	// #2020: a region whose snippet renders nothing draws no blank band;
	// here the body holds the warning, so the space between the title and
	// the button is the intro, the warning and the link, each one gap apart.
	it('draws no empty region between the title and the button', async () => {
		await setup();

		const button = testPage.getByRole('button', { name: 'Delete this Practice' });
		await expect.element(button).toBeVisible();
		const title = testPage.getByRole('heading', { level: 1, name: 'Delete this Practice' }).element();
		const regions = [...title.parentElement!.children].filter((child) => getComputedStyle(child).display !== 'none');
		expect(regions.every((region) => region.getBoundingClientRect().height > 0)).toBe(true);
	});

	// #1532: starting deletion needs a second factor. She is told so before
	// she tries, with the way to set one up, and enrollment brings her back
	// here.
	it('tells an Owner with no second factor that deleting needs one, in place of the button', async () => {
		await setup({ ...fixture, ...ownerWithoutSecondFactor });

		await expect
			.element(testPage.getByText('You need two-factor authentication before you can delete this Practice.'))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Set up two-factor authentication' }))
			.toHaveAttribute('href', `/mfa/enroll?returnTo=${encodeURIComponent('/practices/practice-1/settings/delete')}`);
		await expect.element(testPage.getByRole('button', { name: 'Delete this Practice' })).not.toBeInTheDocument();
		// The warning still stands; the export needs a second factor too, so
		// it is not offered as a link that would only be refused.
		await expect.element(testPage.getByText(/Deleting starts a 30-day countdown/)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: "Download this Practice's data first" }))
			.not.toBeInTheDocument();
	});
});
