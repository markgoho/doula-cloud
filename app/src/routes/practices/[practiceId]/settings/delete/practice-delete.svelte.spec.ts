import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { billsMedicaid, practiceSession, toApiResponder, toPageState, type RouteFixture } from '../../../../routeFixture.js';
import { covered, exported, fixture, ownerWithoutSecondFactor, pending, status } from './page.fixture.js';
// The stack's gap is a token, which exists only once the tokens load; the
// real app loads them in the root layout.
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMockOrigin.js'));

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
		await setup({ ...fixture, respond: () => jsonResponse({ pending: true, hasUnsettledInvoices: false, needsExport: false, erasesRecordsOfCare: false, finalizeAt: '2027-02-01T00:00:00Z' }) });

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
					? jsonResponse({ pending: true, hasUnsettledInvoices: false, needsExport: false, erasesRecordsOfCare: false, finalizeAt: '2027-02-01T00:00:00Z' })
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
			"Deleting starts a 30-day countdown. After it, what's erased can't be recovered and what stays can't be opened."
		);
		await expect.element(warning).toBeVisible();
		const exportLink = testPage.getByRole('link', { name: "Download this Practice's data" });
		await expect.element(exportLink).toHaveAttribute('href', 'https://api.example.test/api/practices/practice-1/export');
		expect(warning.element().getBoundingClientRect().top).toBeLessThan(button.element().getBoundingClientRect().top);
		expect(exportLink.element().getBoundingClientRect().top).toBeLessThan(button.element().getBoundingClientRect().top);
	});

	// #4623: what stays is said before the button and again in the dialog, and
	// both say what the Privacy Policy says: records held for a Medicaid Claim
	// are erased with the rest, so they are downloaded first.
	it('says what is erased, what stays and who can open it, before the button and in the dialog', async () => {
		await setup({ ...fixture, ...exported, pageData: practiceSession(['owner'], billsMedicaid) });

		const button = testPage.getByRole('button', { name: 'Delete this Practice' });
		await expect.element(button).toBeVisible();
		const facts = [...document.querySelectorAll('dl > div')].map((row) => [
			row.querySelector('dt')?.textContent.trim(),
			row.querySelector('dd')?.textContent.trim()
		]);
		expect(facts).toEqual([
			['Erased', "Every Client's name, contact details, address, date of birth, answers to your questions and the notes on the Client's page"],
			['Medicaid Claim records', 'Erased. The law requires your Practice to keep these, so download them first.'],
			[
				'Stays with DoulaCloud',
				'Visits and Visit notes, plans, Messages and files, Contracts, Invoices and Payments, as they were written, even where they name a Client'
			],
			['Who can open what stays', 'Nobody at this Practice']
		]);
		expect(document.querySelector('dl')!.getBoundingClientRect().bottom).toBeLessThan(
			button.element().getBoundingClientRect().top
		);

		await button.click();

		const dialog = testPage.getByRole('dialog');
		await expect.element(dialog.getByText(/everything kept for Medicaid Claims and any unspent Credits are gone for good/)).toBeVisible();
		await expect.element(dialog.getByText(/nobody at this Practice can open them/)).toBeVisible();
	});

	// #4696: HIPAA has a covered Practice's records destroyed when it leaves.
	it('says a covered Practice\'s records of care are erased too, before the button and in the dialog', async () => {
		await setup({ ...fixture, ...covered });

		const button = testPage.getByRole('button', { name: 'Delete this Practice' });
		await expect.element(button).toBeVisible();
		await expect.element(testPage.getByText(/^Erased. Visits and Visit notes, plans, Messages and files/)).toBeVisible();
		await expect.element(testPage.getByText('Medicaid Claim records')).toBeVisible();
		await expect.element(testPage.getByText(/^The amounts and dates of Contracts, Invoices and Payments, your Credits/)).toBeVisible();
		expect(testPage.getByText(/as they were written/).elements()).toHaveLength(0);

		await button.click();

		const dialog = testPage.getByRole('dialog');
		await expect
			.element(dialog.getByText(/personal details, this Practice's records of care, everything kept for Medicaid Claims and any unspent Credits/))
			.toBeVisible();
		await expect.element(dialog.getByText(/The amounts and dates of its Contracts, Invoices and Payments and DoulaCloud's own/)).toBeVisible();
	});

	it('says nothing of Medicaid Claims with Medicaid billing off', async () => {
		await setup({ ...fixture, ...exported });

		await testPage.getByRole('button', { name: 'Delete this Practice' }).click();

		await expect
			.element(testPage.getByRole('dialog').getByText(/every Client's personal details and any unspent Credits are gone for good/))
			.toBeVisible();
		await expect.element(testPage.getByText('Stays with DoulaCloud')).toBeInTheDocument();
		expect(testPage.getByText(/Medicaid|Claim/).elements()).toHaveLength(0);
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
			.element(testPage.getByRole('link', { name: "Download this Practice's data" }))
			.not.toBeInTheDocument();
	});
});

function answer({ reads, start }: { reads: object[]; start?: Response }) {
	Object.assign(pageState, toPageState(fixture));
	let read = 0;
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
		if (init?.method === 'POST') return Promise.resolve(start!);
		const body = reads[Math.min(read, reads.length - 1)];
		read += 1;
		return Promise.resolve(jsonResponse(body));
	});
}
const current = { ...status, needsExport: false };

function startBody(): unknown {
	const call = apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'POST');
	return JSON.parse(call![1]!.body as string);
}

// #1462: deletion waits for a download nothing has changed since. #1401: it
// asks one optional question.
describe('Delete-this-Practice settings screen, before the dialog', () => {
	const EXPORT_FIRST = "Download this Practice's data, then delete it. A download only counts until something here changes.";
	const deleteButton = testPage.getByRole('button', { name: 'Delete this Practice' });
	const dialog = testPage.getByRole('dialog');
	const summary = testPage.getByRole('link', { name: EXPORT_FIRST });
	const movingTo = testPage.getByLabelText('What are you moving to? (optional)');

	it('asks for the download, and a press without one opens no dialog', async () => {
		await setup();

		await expect.element(testPage.getByText(EXPORT_FIRST)).toBeVisible();
		await deleteButton.click();

		await expect.element(summary).toHaveAttribute('href', 'https://api.example.test/api/practices/practice-1/export');
		await expect.element(dialog).not.toBeInTheDocument();
	});

	it('opens the dialog once the download is there, and sends the answer', async () => {
		answer({ reads: [status, current, { ...current, pending: true, finalizeAt: '2027-02-01T00:00:00Z' }], start: jsonResponse({}) });
		await render(Page, {});

		await movingTo.fill('A spreadsheet');
		await deleteButton.click();
		await dialog.getByRole('button', { name: 'Delete this Practice' }).click();

		await expect.element(testPage.getByText(/scheduled to be deleted on/)).toBeVisible();
		expect(startBody()).toEqual({ movingTo: 'A spreadsheet' });
	});

	it('closes the dialog and says so in the summary when something changed while it was open', async () => {
		answer({
			reads: [current, current, status],
			start: jsonResponse({ code: 'EXPORT_REQUIRED', message: EXPORT_FIRST }, 409)
		});
		await render(Page, {});

		await deleteButton.click();
		await dialog.getByRole('button', { name: 'Delete this Practice' }).click();

		await expect.element(summary).toBeVisible();
		await expect.element(dialog).not.toBeInTheDocument();
	});

	it('sends an answer that is too long back to its field', async () => {
		const tooLong = "What you're moving to must be 500 characters or fewer";
		answer({ reads: [current], start: jsonResponse({ message: tooLong, details: { movingTo: tooLong } }, 400) });
		await render(Page, {});

		await deleteButton.click();
		await dialog.getByRole('button', { name: 'Delete this Practice' }).click();

		await expect.element(testPage.getByRole('link', { name: tooLong })).toHaveAttribute('href', '#practice-delete-moving-to');
		await expect.element(movingTo).toHaveAttribute('aria-invalid', 'true');
	});

	it('keeps any other refusal in the dialog', async () => {
		answer({ reads: [current], start: jsonResponse({ message: 'Down' }, 503) });
		await render(Page, {});

		await deleteButton.click();
		await dialog.getByRole('button', { name: 'Delete this Practice' }).click();

		await expect.element(dialog.getByText('Down', { exact: true })).toBeVisible();
	});

	it('opens no dialog when an Invoice was raised since the page was read', async () => {
		answer({ reads: [current, { ...current, hasUnsettledInvoices: true }] });
		await render(Page, {});

		await deleteButton.click();

		await expect.element(testPage.getByText(/has an unsettled Invoice/)).toBeVisible();
		await expect.element(dialog).not.toBeInTheDocument();
	});

	it('opens no dialog when the check itself fails', async () => {
		Object.assign(pageState, toPageState(fixture));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(current)).mockResolvedValue(jsonResponse({ message: 'Down' }, 503));
		await render(Page, {});

		await deleteButton.click();

		await expect.element(testPage.getByRole('alert')).toBeVisible();
		await expect.element(dialog).not.toBeInTheDocument();
	});

	it('says on the restore screen when the data can be downloaded', async () => {
		await setup({ ...fixture, ...pending });

		await expect
			.element(testPage.getByText("You can download this Practice's data before a deletion starts or after you restore it, not in between."))
			.toBeVisible();
		await expect.element(movingTo).not.toBeInTheDocument();
	});
});
