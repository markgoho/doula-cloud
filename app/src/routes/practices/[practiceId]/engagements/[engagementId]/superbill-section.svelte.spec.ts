import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import { NOT_ENTERED, addressAnswer, centsToDollars, dollarsToCents, loadSuperbills, missingItems, namedDoulas, type SuperbillList, type SuperbillPreview } from './superbills/superbill.js';
import { PageRead } from '#lib/pageRead.svelte.js';
import SuperbillSection from './SuperbillSection.svelte';
import { options } from './superbills/[superbillId]/page.fixture.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-start -- the spec's own mocks of the API and navigation, which a spec file must declare itself
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));


const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));
// jscpd:ignore-end

const list = {
	items: [
		{ superbillId: 'sb-1', status: 'draft', createdAt: '2027-03-20T16:00:00Z', lineCount: 1, totalCents: 5000 },
		{ superbillId: 'sb-2', status: 'issued', reference: 'SB-0001', createdAt: '2027-03-01T16:00:00Z', issuedAt: '2027-03-02T16:00:00Z', lineCount: 3, totalCents: 450_000 }
	],
	amountPaidCents: 450_000,
	issuedChargesCents: 450_000,
	outOfDate: false
};

async function setup(respond: (path: string, init?: RequestInit) => Promise<Response> | Response) {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	apiFetchWithSession.mockImplementation(respond);
	const read = new PageRead<SuperbillList>();
	await render(SuperbillSection, { practiceId: 'practice-1', engagementId: 'engagement-1', read });
	return { read };
}

const readAgain = (read: PageRead<SuperbillList>) =>
	read.refresh(() => loadSuperbills('practice-1', 'engagement-1'), 'We could not load the Superbills.');

const down = () => jsonResponse({ code: 'INTERNAL', message: 'list read failed' }, 500);

const outOfDateNotice = () => page.getByText('The Superbills may be out of date. They could not be refreshed.');

async function setupWithFailedSecondRead() {
	const { read } = await setup(() => jsonResponse(list));
	await expect.element(page.getByRole('button', { name: 'Download PDF' })).toBeVisible();
	apiFetchWithSession.mockImplementation(() => down());
	await readAgain(read);
}

describe('The Superbills section of an Engagement (#3392)', () => {
	it('lists each Superbill with its state and the way into a draft', async () => {
		await setup(() => jsonResponse(list));

		await expect.element(page.getByRole('listitem').filter({ hasText: 'SB-0001' }).getByText('Issued')).toBeVisible();
		await expect.element(page.getByRole('listitem').filter({ hasText: 'Superbill' }).getByText('Draft', { exact: true })).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Prepare' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1/superbills/sb-1');
		expect(page.getByRole('link', { name: 'Prepare' }).elements()).toHaveLength(1);
	});

	it('prompts to void and reissue when a Refund took the amount paid below the issued charges', async () => {
		await setup(() => jsonResponse({ ...list, amountPaidCents: 100_000, outOfDate: true }));

		await expect
			.element(page.getByText('A Refund or a reversed Payment left $1,000.00 paid, below the $4,500.00 these Superbills charge.', { exact: false }))
			.toBeVisible();
	});

	it('says nothing of it while the amount paid covers the issued charges', async () => {
		await setup(() => jsonResponse(list));

		await expect.element(page.getByRole('listitem').filter({ hasText: 'SB-0001' }).getByText('Issued')).toBeVisible();
		expect(page.getByText('A Refund or a reversed Payment', { exact: false }).elements()).toHaveLength(0);
	});

	it('downloads an issued Superbill as its PDF', async () => {
		await setup((path) => (path.endsWith('/sb-2/pdf') ? new Response('%PDF-', { headers: { 'Content-Type': 'application/pdf' } }) : jsonResponse(list)));
		const clicked: string[] = [];
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
			clicked.push(this.download);
		});

		await page.getByRole('button', { name: 'Download PDF' }).click();

		await vi.waitFor(() => expect(clicked).toEqual(['superbill-SB-0001.pdf']));
		expect(page.getByRole('button', { name: 'Download PDF' }).elements()).toHaveLength(1);
	});

	it('says when the PDF could not be downloaded', async () => {
		await setup((path) => (path.endsWith('/pdf') ? jsonResponse({ code: 'GONE', message: 'This Superbill can no longer be downloaded.' }, 410) : jsonResponse(list)));

		await page.getByRole('button', { name: 'Download PDF' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('can no longer be downloaded');
	});

	it('marks a voided Superbill with its reason and offers no download', async () => {
		await setup(() =>
			jsonResponse({
				...list,
				items: [{ superbillId: 'sb-3', status: 'voided', reference: 'SB-0002', createdAt: '', voidedAt: '2027-03-05T16:00:00Z', voidReason: 'Wrong dates', lineCount: 1, totalCents: 100 }]
			})
		);

		await expect.element(page.getByRole('listitem').filter({ hasText: 'SB-0002' }).getByText('Voided', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Voided: Wrong dates')).toBeVisible();
		expect(page.getByRole('button', { name: 'Download PDF' }).elements()).toHaveLength(0);
	});

	it('voids an issued Superbill with a reason and shows the list again', async () => {
		const bodies: string[] = [];
		let isVoided = false;
		await setup((path, init) => {
			if (init?.method === 'POST' && path.endsWith('/sb-2/void')) {
				bodies.push(bodyText(init));
				isVoided = true;
				return jsonResponse({});
			}
			return jsonResponse(isVoided ? { ...list, items: [{ ...list.items[1], status: 'voided', voidReason: 'Wrong dates' }] } : list);
		});

		await page.getByRole('button', { name: 'Void SB-0001' }).click();
		await page.getByLabelText('Reason').fill('  Wrong dates ');
		await page.getByRole('button', { name: 'Void SB-0001' }).click();

		await expect.element(page.getByText('Voided: Wrong dates')).toBeVisible();
		expect(bodies).toEqual(['{"reason":"Wrong dates"}']);
		await expect.element(page.getByRole('status')).toHaveTextContent('SB-0001 is voided');
		await expect.element(page.getByRole('status')).toHaveFocus();
	});

	it('asks for a reason before sending and can be canceled', async () => {
		await setup(() => jsonResponse(list));

		await page.getByRole('button', { name: 'Void SB-0001' }).click();
		await page.getByRole('button', { name: 'Void SB-0001' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Say why this Superbill is being voided');

		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(page.getByRole('button', { name: 'Void SB-0001' })).toHaveFocus();
	});

	it('says why a void was refused', async () => {
		await setup((path, init) =>
			init?.method === 'POST' && path.endsWith('/void') ? jsonResponse({ code: 'FAILED_PRECONDITION', message: 'Only an issued Superbill can be voided.' }, 409) : jsonResponse(list)
		);

		await page.getByRole('button', { name: 'Void SB-0001' }).click();
		await page.getByLabelText('Reason').fill('x');
		await page.getByRole('button', { name: 'Void SB-0001' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('Only an issued Superbill can be voided.');
	});

	it('keeps the list, says the Superbill is voided and offers no second void when the read after it fails (#4153)', async () => {
		let isVoided = false;
		await setup((_path, init) => {
			if (init?.method === 'POST') {
				isVoided = true;
				return jsonResponse({}, 200);
			}
			return isVoided ? down() : jsonResponse({ ...list, outOfDate: true });
		});

		await page.getByRole('button', { name: 'Void SB-0001' }).click();
		await page.getByLabelText('Reason').fill('Wrong dates');
		await page.getByRole('button', { name: 'Void SB-0001' }).click();

		await expect.element(page.getByRole('status').filter({ hasText: 'SB-0001 is voided.' })).toBeVisible();
		await expect.element(outOfDateNotice()).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
		await expect.element(page.getByText('Voided: Wrong dates')).toBeVisible();
		expect(page.getByRole('button', { name: 'Void SB-0001' }).elements()).toHaveLength(0);
		expect(page.getByRole('button', { name: 'Download PDF' }).elements()).toHaveLength(0);
		expect(page.getByText(/these Superbills charge/).elements()).toHaveLength(0);
	});

	it('says so when there is none', async () => {
		await setup(() => jsonResponse({ ...list, items: [] }));

		await expect.element(page.getByText('No Superbill yet.')).toBeVisible();
	});

	it('starts a draft and goes to it', async () => {
		await setup((_path, init) => (init?.method === 'POST' ? jsonResponse({ superbillId: 'sb-9' }, 201) : jsonResponse({ ...list, items: [] })));

		await page.getByRole('button', { name: 'Start a Superbill' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1/engagements/engagement-1/superbills/sb-9'));
	});

	it('says why a draft could not be started', async () => {
		await setup((_path, init) =>
			init?.method === 'POST' ? jsonResponse({ code: 'FORBIDDEN', message: 'Not allowed.' }, 403) : jsonResponse({ ...list, items: [] })
		);

		await page.getByRole('button', { name: 'Start a Superbill' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('Not allowed.');
	});

	it('says when the list could not be read', async () => {
		await setup(() => down());

		await expect.element(page.getByRole('alert')).toHaveTextContent(SERVICE_PROBLEM);
	});

	it('keeps the list, says it may be out of date and offers to try again when a second read fails (#4100)', async () => {
		await setupWithFailedSecondRead();

		await expect.element(outOfDateNotice()).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Download PDF' })).toBeVisible();

		const answer = Promise.withResolvers<Response>();
		apiFetchWithSession.mockImplementation(() => answer.promise);
		await page.getByRole('button', { name: 'Try again' }).click();
		await expect.element(outOfDateNotice()).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Try again' })).toHaveAttribute('aria-busy', 'true');

		answer.resolve(jsonResponse({ ...list, items: [] }));
		await expect.element(page.getByText('No Superbill yet.')).toBeVisible();
		expect(outOfDateNotice().elements()).toHaveLength(0);
	});

	it('goes on saying so when trying again fails too', async () => {
		await setupWithFailedSecondRead();

		await page.getByRole('button', { name: 'Try again' }).click();

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(3));
		await expect.element(outOfDateNotice()).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
	});
});

describe('Charges typed as dollars', () => {
	it.each([
		['50', 5000],
		['50.5', 5050],
		['$1,0', undefined],
		['0.05', 5],
		['abc', undefined],
		['', undefined]
	])('reads %j as %j cents', (text, cents) => {
		expect(dollarsToCents(text)).toBe(cents);
	});

	it('writes cents as dollars', () => {
		expect(centsToDollars(5050)).toBe('50.50');
	});
});

describe('What a Superbill is missing', () => {
	const line = { lineId: 'l1', serviceDate: '2027-03-01', serviceType: 'prenatal', procedureCode: 'T1032', units: 4, placeOfService: '12', diagnosisCode: 'Z32.2', chargeCents: 5000 } as const;
	const draft = { superbillId: 's', engagementId: 'e', status: 'draft', createdAt: '', visitLines: [], amountPaidCents: 0, onLinesCents: 0, onOtherSuperbillsCents: 0, leftCents: 0, includeContractPrice: false,
	includeHours: false,
	hours: { terms: [], hasRate: false, gaps: [] },
	includeBirthDate: false, options } satisfies Omit<SuperbillPreview['draft'], 'lines'>;
	const complete: SuperbillPreview = {
		draft: { ...draft, lines: [{ ...line, staffId: 'd1', staffName: 'Ana', staffNpi: '1234567893' }] },
		client: { givenName: 'Nadia', dateOfBirth: '1991-05-04', addressLine1: '1 Main St' },
		provider: { billingName: 'LLC', addressLine1: '12 Main St', phone: '1', ein: '123456789' }
	};

	it('is nothing when every detail is entered', () => {
		expect(missingItems(complete)).toEqual([]);
	});

	it('names each missing detail, a doula with no NPI first, with the insurer line', () => {
		const bare: SuperbillPreview = {
			draft: { ...draft, lines: [{ ...line, staffId: 'd1', staffName: 'Ana' }, { ...line, staffId: 'd1', staffName: 'Ana' }, { ...line, staffId: 'd2' }, { ...line }] },
			client: { givenName: 'Nadia' },
			provider: {}
		};

		expect(missingItems(bare)).toEqual([
			'Ana has no NPI. An insurer is likely to refuse it.',
			'A doula has no NPI. An insurer is likely to refuse it.',
			"The Client's date of birth is missing.",
			"The Client's address is missing.",
			"The Practice's billing name is missing.",
			"The Practice's billing address is missing.",
			"The Practice's billing phone number is missing.",
			"The Practice's billing EIN is missing."
		]);
	});

	it('names each doula once and an address by its parts', () => {
		expect(namedDoulas(complete.draft.lines)).toHaveLength(1);
		expect(addressAnswer({ addressLine1: '1 Main St', addressLocality: 'Rochester', addressRegion: 'NY', addressPostalCode: '14604' })).toBe('1 Main St, Rochester, NY 14604');
		expect(addressAnswer({ addressLine1: '' })).toBe(NOT_ENTERED);
	});
});
