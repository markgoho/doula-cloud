import { page as testPage, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import { followTheRecordAddress, openSection } from '#testing/recordAddress.svelte.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { defined } from '#testing/defined.js';
import { pageState } from '#testing/routePage.js';
import '#lib/styles/app.css';
import { goto } from '$app/navigation';
import { toPageState } from '../../../../routeFixture.js';
import Page from './EngagementScreen.svelte';
import { beforeTheBirth, contract, detail, fixture, onCallPanel, session, typical, withAnOutOfDateSuperbill } from './page.fixture.js';
// jscpd:ignore-start -- vi.mock is hoisted per file, so each spec of the record declares its own
if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));
followTheRecordAddress(goto);
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('#lib/pushRefresh.js', () => ({ subscribeToThreadPushMessages: vi.fn(() => vi.fn()) }));
// jscpd:ignore-end

type Respond = (path: string) => Response;

interface RecordForm {
	name: string;
	/**
	The section it opens in; undefined for an act on the header strip.
	*/
	section?: string;
	opener: RegExp;
	/**
	The act in the menu the opener shows, where the opener is a menu.
	*/
	item?: RegExp;
	data?: object;
	respond?: Respond;
}

const base: Respond = (path) => fixture.respond!(path);
const answering =
	(ending: string, body: unknown): Respond =>
	(path) =>
		path.endsWith(ending) ? jsonResponse(body) : base(path);

const noOpenRequest = { ...contract, voidRequests: undefined };
const openInvoice = {
	id: 'invoice-1',
	contractId: 'contract-1',
	status: 'open',
	amountCents: 90_000,
	currency: 'usd',
	createdAt: '2026-10-09T15:00:00Z',
	raisedOn: '2026-10-09',
	dueOn: '2026-11-08',
	reference: 'INV-0001',
	billingMode: 'by_hand',
	refundedCents: 0,
	refundableCents: 0,
	reversible: false,
	daysOverdue: 0,
	paymentProcessing: false
};
const paidInvoice = { ...openInvoice, status: 'paid', activePaymentId: 'payment-1', refundableCents: 90_000, reversible: true };
const claimVisits = {
	items: [{ visitId: 'visit-1', serviceDate: '2026-08-01', renderingStaffId: 'staff-1', renderingName: 'Bo Ng', minutes: 60, pickable: true }]
};

/*
 * The record's in-place forms and drawers with a Cancel (#4559).
 * `cancelOnEscape.usage.spec.ts` finds a new one and refuses it without the
 * rule; this opens each one and presses the keys.
 */
const FORMS: RecordForm[] = [
	{ name: 'Visit Change', section: 'Visits', opener: /^Change the Visit/ },
	{ name: 'Visit Reassign', section: 'Visits', opener: /^Reassign the Visit/ },
	{ name: 'Visit Move', section: 'Visits', opener: /^(Move|Schedule) the Visit/ },
	{ name: 'Add a Visit', section: 'Visits', opener: /^Add a Visit$/ },
	{ name: 'Birth Plan', section: 'Birth Plan', opener: /^Change the Birth Plan$/ },
	{ name: 'Care Plan answer', section: 'Care Plan', opener: /^(Change|Add): /, data: typical.component!.props!.data as object, respond: typical.respond },
	{ name: 'Birth outcome', section: 'Birth outcome', opener: /^Correct what was recorded$/ },
	{ name: 'Draft Contract', section: 'Contract', opener: /^Change the Draft Contract$/, respond: answering('/contract', { ...noOpenRequest, status: 'draft', signed: undefined, sent: undefined, hasSignedPdf: false }) },
	{ name: 'Decline a void request', section: 'Contract', opener: /^Decline$/ },
	{ name: 'Ask to void', section: 'Contract', opener: /^Ask an Owner or Admin to void/, data: { session: { ...session, roles: ['doula'] } }, respond: answering('/contract', noOpenRequest) },
	{ name: 'Payer', section: 'Payer', opener: /^Record who pays$/, respond: answering('/payer-periods', { items: [] }) },
	{ name: 'Claims', section: 'Claims', opener: /^Start a Claim$/, respond: (path) => (path.endsWith('/claims/visits') ? jsonResponse(claimVisits) : answering('/claims', { items: [] })(path)) },
	{ name: 'Void a Superbill', section: 'Superbills', opener: /^Void SB-9999$/, respond: withAnOutOfDateSuperbill.respond },
	{ name: 'Send an Invoice', section: 'Invoices', opener: /^(Create|Send) an(other)? Invoice$/ },
	{ name: 'Send the first Invoice', section: 'Invoices', opener: /^(Create|Send) an(other)? Invoice$/, respond: answering('/payments/billing-mode', {}) },
	{ name: 'Record payment', section: 'Invoices', opener: /^Record payment/, respond: answering('/contract/invoices', { items: [openInvoice] }) },
	{ name: 'Reverse payment', section: 'Invoices', opener: /^More acts/, item: /^Reverse payment$/, respond: answering('/contract/invoices', { items: [paidInvoice] }) },
	{ name: 'Offer to a Doula', section: 'Offers', opener: /^Offer to a Doula$/ },
	{ name: 'Record fee payment', section: 'Doula fees', opener: /^Record fee payment/ },
	{ name: 'Add time away', section: 'On call', opener: /^Add time away$/, data: beforeTheBirth.component!.props!.data as object, respond: answering('/on-call', { ...onCallPanel, gaps: [] }) },
	{ name: 'End care', opener: /^End care$/ },
	{ name: 'Due date', opener: /due date$/, data: beforeTheBirth.component!.props!.data as object }
];

const cancel = () => testPage.getByRole('button', { name: 'Cancel', exact: true });

async function setup({ section, opener, item, data = {}, respond = base }: RecordForm) {
	await testPage.viewport(1280, 900);
	apiFetchWithSession.mockImplementation((path: string) => Promise.resolve(respond(path)));
	await render(Page, { data: { ...detail, session, ...data } } as never);
	if (section) await openSection(section);
	// A paid Invoice's acts are inside its card.
	if (item) await testPage.getByText(openInvoice.reference, { exact: true }).click();
	const button = () => testPage.getByRole('button', { name: opener }).first();
	await expect.element(button()).toBeVisible();
	const openIt = async () => {
		(button().element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		if (item) await userEvent.keyboard('{Tab}{Tab}{Enter}');
		await expect.element(cancel()).toBeVisible();
	};
	await openIt();
	return { button, openIt };
}

/*
 * Types in, or chooses from, the first field of the form its Cancel belongs to.
 * `querySelector`, since which field comes first is the only thing asked and no
 * role says it.
 */
async function answerFirstField(): Promise<HTMLInputElement> {
	let scope = defined(cancel().element().parentElement);
	while (!scope.querySelector('input, textarea, select')) scope = defined(scope.parentElement);
	const field = defined(scope.querySelector<HTMLInputElement>('input:not(:disabled), textarea, select'));
	field.focus();
	if (field.type === 'radio' || field.type === 'checkbox') await userEvent.keyboard(field.checked ? '{ArrowDown}' : ' ');
	else if (field instanceof HTMLSelectElement) await userEvent.selectOptions(field, defined([...field.options].find((option) => !option.selected && !option.disabled)));
	else await userEvent.fill(field, { date: '2026-11-02', 'datetime-local': '2026-11-02T09:00', time: '09:00' }[field.type] ?? '7');
	return document.activeElement as HTMLInputElement;
}

describe('Escape in each form on the Engagement record (#4559)', () => {
	it.each(FORMS)('$name: Escape is Cancel while nothing is answered', async (form) => {
		const { button } = await setup(form);

		await userEvent.keyboard('{Escape}');

		await expect.element(cancel()).not.toBeInTheDocument();
		await expect.element(button()).toHaveFocus();
	});

	it.each(FORMS)('$name: Escape keeps an answer, and Cancel puts it away', async (form) => {
		await setup(form);
		const field = await answerFirstField();
		const { value } = field;

		await userEvent.keyboard('{Escape}{Escape}');

		await expect.element(cancel()).toBeVisible();
		await expect.element(field).toHaveFocus();
		expect(field.value).toBe(value);

		await cancel().click();
		await expect.element(cancel()).not.toBeInTheDocument();
	});
});
