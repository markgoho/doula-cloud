import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../../../../routeFixture.js';
import {
	data,
	fixture,
	issuedReceipt,
	outOfDateReceipt,
	openStripe,
	paidByHandReturned,
	paidStripe,
	voided,
	withoutReceipt
} from './page.fixture.js';
import Page from './+page.svelte';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The Client's Invoices (#1564). The fixture holds every state at once;
 * a state it does not hold is a spread of `data`, never a second object.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

function jsonResponse(body: unknown) {
	return { ok: true, json: () => Promise.resolve(body) } as Response;
}

async function setupInvoices(respond: (path: string) => Promise<Response> | Response = toApiResponder(fixture)) {
	apiFetchWithSession.mockReset();
	const receipts = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string) =>
		path.includes('/superbills') && !path.endsWith('/pdf') ? receipts(path) : respond(path)
	);
	await render(Page);
}

/**
A page of the list departing from the fixture's own.
*/
const pageOf = (items: unknown[], extra: Record<string, unknown> = {}) =>
	jsonResponse({ ...data, items, totalToPayCents: 0, totalToPayCount: 0, ...extra });

describe('Client-portal Invoices (#1564)', () => {
	it("heads each section with the register's own question", async () => {
		await setupInvoices();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Invoices' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'What you still owe' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'What you have paid' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'What you no longer owe' })).toBeVisible();
	});

	it("writes the server's total, not a sum of the page", async () => {
		await setupInvoices(() => pageOf([openStripe, { ...openStripe, id: 'invoice-second' }], { totalToPayCents: 77_700 }));

		await expect.element(page.getByText('Total to pay')).toBeVisible();
		await expect.element(page.getByText('$777.00')).toBeVisible();
	});

	it('draws no total for one Invoice, whose own amount is it', async () => {
		await setupInvoices(() => pageOf([openStripe], { totalToPayCents: 77_700 }));

		await expect.element(page.getByRole('heading', { name: 'What you still owe' })).toBeVisible();
		await expect.element(page.getByText('Total to pay')).not.toBeInTheDocument();
	});

	it('gives each Invoice one fixed label, an unpaid one its due day alone, and a returned one its amount', async () => {
		await setupInvoices();

		expect(page.getByText('Not yet paid').elements()).toHaveLength(0);
		await expect.element(page.getByText('Due Feb 1, 2027').last()).toBeVisible();
		await expect.element(page.getByText('Paid', { exact: true }).last()).toBeVisible();
		await expect.element(page.getByText('Paid — $250.00 returned to you').last()).toBeVisible();
		await expect.element(page.getByText('You no longer owe this', { exact: true }).last()).toBeVisible();
	});

	it('gives each unpaid Invoice its own due day as its status (#2836)', async () => {
		await setupInvoices();

		await expect.element(page.getByText('Due Feb 1, 2027').last()).toBeVisible();
		await expect.element(page.getByText('Due May 10, 2027').last()).toBeVisible();
	});

	it('leaves the day out, and says nothing in its place, where the server sent none', async () => {
		await setupInvoices(() =>
			pageOf([{ ...openStripe, dueOn: undefined }], { totalToPayCents: openStripe.amountCents, totalToPayCount: 1 })
		);

		await expect.element(page.getByText('Not yet paid').last()).toBeVisible();
		expect(document.body.textContent).not.toMatch(/\bdue\b/i);
	});

	it('reads the same way when the day has long passed, and never says overdue or late', async () => {
		await setupInvoices(() =>
			pageOf([{ ...openStripe, dueOn: '2020-01-31' }], { totalToPayCents: openStripe.amountCents, totalToPayCount: 1 })
		);

		await expect.element(page.getByText('Due Jan 31, 2020').last()).toBeVisible();
		expect(document.body.textContent).not.toMatch(/overdue|\blate\b/i);
	});

	it('links each row to its own page by Invoice number', async () => {
		await setupInvoices();

		await expect
			.element(page.getByRole('link', { name: paidStripe.reference }))
			.toHaveAttribute('href', `/portal/engagements/engagement-1/invoices/${paidStripe.id}`);
	});

	it('says every Invoice is paid, and how much came back, when nothing is owed', async () => {
		await setupInvoices(() => pageOf([paidByHandReturned, paidStripe]));

		await expect
			.element(page.getByText('You have paid every invoice for this care. $250.00 of it was returned to you.').last())
			.toBeVisible();
	});

	it('leaves out the returned sentence when nothing went back', async () => {
		await setupInvoices(() => pageOf([paidStripe]));

		await expect.element(page.getByText('You have paid every invoice for this care.').last()).toBeVisible();
		expect(page.getByText(/returned to you/).elements()).toHaveLength(0);
	});

	it('renders both empty sections when there are no Invoices at all', async () => {
		await setupInvoices(() => pageOf([]));

		await expect.element(page.getByText('No invoices yet.').last()).toBeVisible();
		await expect.element(page.getByText('No payments yet.').last()).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'What you no longer owe' })).not.toBeInTheDocument();
	});

	it('says there are no Payments while she still owes and has paid nothing', async () => {
		await setupInvoices(() => pageOf([openStripe], { totalToPayCents: openStripe.amountCents }));

		await expect.element(page.getByText('No payments yet.').last()).toBeVisible();
	});

	it('claims no sentence when every Invoice is void, and shows no "balance" anywhere', async () => {
		await setupInvoices(() => pageOf([voided]));

		await expect.element(page.getByRole('heading', { name: 'What you no longer owe' })).toBeVisible();
		expect(page.getByText(/every Invoice|no Invoices/i).elements()).toHaveLength(0);
		expect(document.body.textContent).not.toMatch(/balance/i);
	});

	it('says so when the Invoices cannot be read', async () => {
		await setupInvoices(() => Promise.resolve({ ok: false, text: () => Promise.resolve('boom') } as Response));

		await expect.element(page.getByText('boom')).toBeVisible();
	});

	it('falls back to a generic sentence when the failure is not an Error', async () => {
		// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the test is of a non-Error rejection
		await setupInvoices(() => Promise.reject('nope'));

		await expect.element(page.getByText("We couldn't load the invoices.")).toBeVisible();
	});

	it('offers each issued receipt for insurance under what she has paid, with the approved line', async () => {
		await setupInvoices();

		await expect.element(page.getByRole('heading', { name: 'Receipt for insurance' })).toBeVisible();
		await expect
			.element(page.getByText('Send this to your insurer, or to your HSA or FSA. The insurer decides whether to pay you back.'))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: `Download receipt ${issuedReceipt.reference} (PDF)` })).toBeVisible();
	});

	it('tells her to ask her doula for a new receipt, and offers no download, while it is out of date', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((path: string) => Promise.resolve(outOfDateReceipt.respond!(path)));
		await render(Page);

		await expect.element(page.getByText('Your receipt is out of date because of a refund or a changed payment. Ask your doula for a new one.')).toBeVisible();
		expect(page.getByRole('button', { name: /Download receipt/ }).elements()).toHaveLength(0);
	});

	it('leaves the section out, rather than a line pointing at nothing, when she has no receipt', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((path: string) => Promise.resolve(withoutReceipt.respond!(path)));
		await render(Page);

		await expect.element(page.getByRole('heading', { name: 'What you have paid' })).toBeVisible();
		expect(page.getByRole('heading', { name: 'Receipt for insurance' }).elements()).toHaveLength(0);
		expect(page.getByRole('button', { name: /Download receipt/ }).elements()).toHaveLength(0);
	});

	it('fetches the receipt PDF of her own Engagement when she asks for it', async () => {
		await setupInvoices((path) =>
			path.endsWith('/pdf') ? new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), { status: 200 }) : pageOf([])
		);

		await page.getByRole('button', { name: `Download receipt ${issuedReceipt.reference} (PDF)` }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/portal/engagements/engagement-1/superbills/${issuedReceipt.superbillId}/pdf`);
	});

	it('says in words when the receipt cannot be downloaded', async () => {
		await setupInvoices((path) => (path.endsWith('/pdf') ? new Response('gone', { status: 410 }) : pageOf([])));

		await page.getByRole('button', { name: `Download receipt ${issuedReceipt.reference} (PDF)` }).click();

		await expect.element(page.getByRole('alert')).toBeVisible();
	});

	it('says in words when the receipts cannot be read, and leaves her invoices', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((path: string) =>
			path.includes('/superbills') ? Promise.reject(new Error('receipts down')) : Promise.resolve(jsonResponse(data))
		);
		await render(Page);

		await expect.element(page.getByText('receipts down')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'What you have paid' })).toBeVisible();
	});

	it('falls back to a generic sentence when the receipts failure is not an Error', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((path: string) =>
			// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the test is of a non-Error rejection
			path.includes('/superbills') ? Promise.reject('nope') : Promise.resolve(jsonResponse(data))
		);
		await render(Page);

		await expect.element(page.getByText("We couldn't load your receipts.")).toBeVisible();
	});

	it('loads the next page on request', async () => {
		let calls = 0;
		await setupInvoices((path) => {
			calls += 1;
			return path.includes('cursor=')
				? pageOf([paidStripe])
				: pageOf([openStripe], { hasMore: true, nextCursor: 'next', totalToPayCents: openStripe.amountCents });
		});

		await page.getByRole('button', { name: /load more|show more/i }).first().click();

		await expect.element(page.getByRole('link', { name: paidStripe.reference })).toBeVisible();
		expect(calls).toBe(2);
	});
});
