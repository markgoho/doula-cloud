import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { clearPageOverride, overridePage } from '#lib/appState.svelte.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { toPageState } from '../../../routeFixture.js';
import type { ContractGroupsData } from '#lib/contract.js';
import { FORMER_COLLEAGUE } from '#lib/personName.js';
import { contractorItems, data, doulas, fixture, groupsOf, items, longBook, pageOf, queue, withheldItems } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { goto } from '$app/navigation';
import Page from './ContractsScreen.svelte';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

vi.mock('$app/navigation', () => ({
	invalidate: vi.fn(),
	goto: vi.fn(),
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn(),
	replaceState: vi.fn(),
	snapshot: vi.fn()
}));

const item = (index: number) => defined(items[index]);
const practiceUrl = 'https://example.test/practices/practice-1/contracts';
const sessionOf = (roles: string[], extra: Record<string, unknown> = {}) => ({
	session: { ...(fixture.pageData as { session: object }).session, roles, ...extra }
});

type Properties = Record<string, unknown>;
const ownerProperties = { data, isQueueExpected: true, queue, doulas, isRosterLanded: true };
async function setupAnswered() {
	apiFetchWithSession.mockResolvedValue(jsonResponse({}));
	const onRetry = vi.fn().mockResolvedValue(undefined);
	await setup({ props: { ...ownerProperties, onRetry } });
	return onRetry;
}
const withoutRequests ={ ...ownerProperties, queue: { items: [], hasMore: false, total: 0 } };

async function setup({
	query = '',
	props: properties = ownerProperties,
	session = sessionOf(['owner']),
	width = 1440
}: { query?: string; props?: Properties; session?: object; width?: number } = {}) {
	Object.assign(pageState, toPageState(fixture));
	pageState.url = new URL(`${practiceUrl}${query}`);
	pageState.data = session as Record<string, unknown>;
	await testPage.viewport(width, 900);
	return render(Page, properties);
}

const downloads: { click?: MockInstance<HTMLAnchorElement['click']> } = {};

beforeEach(() => {
	apiFetchWithSession.mockReset();
	downloads.click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
	vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:contracts');
	vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
	vi.mocked(goto).mockReset();
});

afterEach(() => {
	vi.restoreAllMocks();
	clearPageOverride();
	Object.assign(pageState, toPageState(fixture));
});

const noRequests = { ...queue, items: [], total: 0 };
const listOrQueue = (contracts: Parameters<typeof pageOf>[0], matched: typeof queue) => async (path: string) =>
	jsonResponse(path.includes('void-requests') ? matched : pageOf(contracts));
const sentName = item(1).clientName;
async function searchLongBookFor(text: string) {
	await setup({ props: { ...ownerProperties, ...longBook.component?.props } });
	await testPage.getByRole('searchbox', { name: 'Find a Contract by Client' }).fill(text);
}
const pdf = () => testPage.getByRole('button', { name: 'Download signed PDF' });
const remind = () => testPage.getByRole('button', { name: 'Send a reminder' });
const row = (name: string | RegExp) => testPage.getByRole('link', { name });

const inCare = (count: number, doulaIds: string[] = []) => ({
	items: Array.from({ length: count }, (_, index) => ({
		clientId: `c${index}`,
		name: `Client Number${index}`,
		openEngagements: [{ engagementId: `e${index}`, engagementStatus: index === 0 ? 'intake' : 'active', kind: 'birth', doulaIds: index === 0 ? doulaIds : [] }]
	})),
	hasMore: false
});

const emptyBook = { data: groupsOf({}), isQueueExpected: false, doulas: [], isRosterLanded: true };

async function setupEmpty(clients: unknown, session = sessionOf(['owner'])) {
	apiFetchWithSession.mockImplementation(async () => jsonResponse(clients));
	await setup({ props: emptyBook, session });
}

const makes = () => testPage.getByRole('link', { name: /^Make a Contract/ });

describe('an empty list', () => {
	it('offers each piece of care under way a Contract, intake included', async () => {
		await setupEmpty(inCare(2));

		await expect.element(testPage.getByText('No Contracts yet.')).toBeVisible();
		await expect.element(makes().first()).toHaveAttribute('href', '/practices/practice-1/engagements/e0#contract');
		expect(makes().elements()).toHaveLength(2);
		expect(testPage.getByRole('link', { name: 'All Clients' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: 'Add a Client' }).elements()).toHaveLength(0);
	});

	it('draws ten and leads to Clients for the rest', async () => {
		await setupEmpty(inCare(11));

		await expect.element(testPage.getByRole('link', { name: 'All Clients' })).toBeVisible();
		expect(makes().elements()).toHaveLength(10);
	});

	it('offers Add a Client where nobody is in care', async () => {
		await setupEmpty(inCare(0));

		await expect.element(testPage.getByRole('link', { name: 'Add a Client' })).toBeVisible();
	});

	it('offers a contractor only that contractor’s care', async () => {
		const session = sessionOf(['doula'], { isContractor: true, staffId: 'staff-1' });
		const clients = inCare(3, ['staff-1']);
		await setupEmpty({ ...clients, items: [...clients.items, { clientId: 'c9', name: 'No Work Yet' }] }, session);

		await expect.element(testPage.getByText('No Contract on your Engagements yet.')).toBeVisible();
		await expect.element(makes()).toBeVisible();
		expect(makes().elements()).toHaveLength(1);
	});

	it('offers a contractor no Client to add', async () => {
		await setupEmpty(inCare(0), sessionOf(['doula'], { isContractor: true }));

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalled());
		await expect.element(testPage.getByText('No Contract on your Engagements yet.')).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Add a Client' }).elements()).toHaveLength(0);
	});

	it('says the plain sentence alone when the read fails', async () => {
		apiFetchWithSession.mockRejectedValue(new TypeError('offline'));
		await setup({ props: emptyBook });

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalled());
		await expect.element(testPage.getByText('No Contracts yet.')).toBeVisible();
		expect(testPage.getByRole('link').elements()).toHaveLength(0);
	});

	it('draws no Doula filter over a list that holds nothing', async () => {
		apiFetchWithSession.mockImplementation(async () => jsonResponse(inCare(1)));
		await setup({ props: { ...emptyBook, doulas: [{ value: 'staff-9', label: 'Priya Raman' }] } });

		await expect.element(testPage.getByText('No Contracts yet.')).toBeVisible();
		await expect.element(testPage.getByRole('combobox', { name: 'Which Contracts' })).not.toBeInTheDocument();
	});

	it('reads nothing while a Doula filter is what empties the list', async () => {
		await setup({ props: { ...emptyBook, data: { ...groupsOf({}), doula: 'staff-9' } } });

		await expect.element(testPage.getByText('No Contracts match.')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('reads nothing while the list holds a Contract', async () => {
		await setup({ props: { ...emptyBook, data } });

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Signed', exact: true })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});

describe('the groups', () => {
	it('draws Not signed, Signed and Voided in that order, each row a link with its name and line', async () => {
		await setup();

		const headings = testPage.getByRole('heading', { level: 2 });
		await expect.element(headings.nth(1)).toHaveTextContent('Not signed');
		await expect.element(headings.nth(2)).toHaveTextContent('Signed');
		await expect.element(headings.nth(3)).toHaveTextContent('Voided');
		await expect.element(row(/Anne-Marie Ochieng-Whitfield/)).toHaveTextContent('Draft');
		await expect.element(row(/Anne-Marie Ochieng-Whitfield/)).toHaveTextContent('$1,500.00');
		await expect.element(row(/persephone/)).toHaveTextContent('Waiting 12 days');
		await expect.element(row(/Quinn Bishop/).first()).toHaveTextContent('Void requested');
		await expect.element(row(/Quinn Bishop/).last()).toHaveTextContent('Voided Nov 9');
	});

	it('leaves a group out that holds nothing', async () => {
		await setup({ props: { ...ownerProperties, data: groupsOf({ signed: [item(2)] }) } });

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Signed', exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Not signed' })).not.toBeInTheDocument();
	});

	it('says a contractor Doula has no Contract on her Engagements yet', async () => {
		await setup({
			session: sessionOf(['doula'], { isContractor: true }),
			props: { data: groupsOf({}), isQueueExpected: false, doulas: [], isRosterLanded: true }
		});

		await expect.element(testPage.getByText('No Contract on your Engagements yet.')).toBeVisible();
	});

	it('says the read failed and tries it again', async () => {
		const onRetry = vi.fn(async () => {});
		await setup({ props: { ...ownerProperties, data: undefined, hasReadFailed: true, onRetry } });

		await expect.element(testPage.getByText("Your Contracts didn't load.")).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
	});

	it('reads the next page of a group under that group', async () => {
		const more = { ...item(2), contractId: 'contract-more', clientName: 'Next Person' };
		apiFetchWithSession.mockResolvedValue(jsonResponse(pageOf([more])));
		await setup({ props: { ...ownerProperties, ...longBook.component?.props } });

		await testPage.getByRole('button', { name: 'Load more' }).click();

		const [path, init] = defined(sentRequests(apiFetchWithSession)[0]);
		expect(path).toBe('/api/practices/practice-1/contracts/list');
		expect(sentJson(init)).toMatchObject({ view: 'signed', cursor: 'cursor-1' });
		await expect.element(row(/Next Person/)).toBeVisible();
	});

	it('says beside the button when more did not load', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('no', 500));
		await setup({ props: { ...ownerProperties, ...longBook.component?.props } });

		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText("More Contracts didn't load. Try again.")).toBeVisible();
	});
});

describe('the chosen Contract', () => {
	it('opens on the first Contract, with its facts', async () => {
		await setup({ props: withoutRequests });

		await expect.element(row(/Anne-Marie Ochieng-Whitfield/)).toHaveAttribute('aria-current', 'true');
		await expect.element(testPage.getByText('Made Nov 8')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Send a reminder' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'Open record' })).toHaveAttribute(
			'href',
			'/practices/practice-1/engagements/eng-1#contract-contract-1'
		);
	});

	it('opens the Contract the address names, with who sent it, when others could have', async () => {
		await setup({ query: '?contract=contract-2' });

		await expect.element(row(/persephone/)).toHaveAttribute('aria-current', 'true');
		await expect.element(testPage.getByText('Opened Nov 12')).toBeVisible();
		await expect.element(testPage.getByText('Reminded Nov 13')).toBeVisible();
		await expect.element(testPage.getByText('Sent Nov 2, by Dee Whitlock')).toBeVisible();
	});

	it('says a Contract that was not opened, and a Sent one with no wait yet', async () => {
		await setup({
			query: '?contract=c',
			props: {
				...ownerProperties,
				data: groupsOf({ 'not-signed': [{ ...item(1), contractId: 'c', openedOn: undefined, remindedOn: undefined, daysWaiting: 0 }] })
			}
		});

		await expect.element(testPage.getByText('Not opened')).toBeVisible();
		await expect.element(testPage.getByText('Sent today').first()).toBeVisible();
	});

	it('opens on the first Contract there is when the address names one that is gone', async () => {
		await setup({ query: '?contract=gone', props: withoutRequests });

		await expect.element(row(/Anne-Marie Ochieng-Whitfield/)).toHaveAttribute('aria-current', 'true');
	});

	it('pages until it finds a Contract on a later page, and opens it', async () => {
		const later = { ...item(2), contractId: 'contract-later', clientName: 'Later Person' };
		apiFetchWithSession.mockResolvedValue(jsonResponse(pageOf([later])));
		await setup({ query: '?contract=contract-later', props: { ...ownerProperties, ...longBook.component?.props } });

		await expect.element(row(/Later Person/)).toHaveAttribute('aria-current', 'true');
	});

	it('says the Doulas to a reader of a Practice with a choice of them, with a neutral avatar', async () => {
		await setup({ query: '?contract=contract-2', session: sessionOf(['owner'], { hasOtherDoulas: true }) });

		await expect.element(testPage.getByText('Kimiko Nakashima')).toBeVisible();
	});

	it('goes back on a phone to the list the Doula filter left', async () => {
		await setup({
			query: '?doula=staff-2&contract=contract-2',
			props: { ...ownerProperties, data: { ...data, doula: 'staff-2' } },
			width: 320
		});

		await expect
			.element(testPage.getByRole('link', { name: 'Contracts', exact: true }))
			.toHaveAttribute('href', '/practices/practice-1/contracts?doula=staff-2');
	});

	it('says no one is on record for a Contract erased by its Client', async () => {
		await setup({
			query: '?contract=c',
			props: {
				...ownerProperties,
				data: groupsOf({ voided: [{ ...item(3), contractId: 'c', voidedByErasure: true }] })
			}
		});

		await expect.element(testPage.getByText('because the Client was erased', { exact: false })).toBeVisible();
	});
});

describe('the Signed PDF', () => {
	it('is offered on a signed Contract and downloads', async () => {
		apiFetchWithSession.mockResolvedValue(new Response(new Blob(['pdf']), { status: 200 }));
		await setup({ query: '?contract=contract-3' });

		await pdf().click();

		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-3/contract/pdf');
		await vi.waitFor(() => expect(downloads.click).toHaveBeenCalledOnce());
		await expect.element(testPage.getByRole('status').filter({ hasText: 'Downloaded the Signed PDF for Quinn Bishop.' })).toBeVisible();
		expect(downloads.click!.mock.contexts[0]).toHaveProperty('download', 'signed-contract-quinn-bishop.pdf');
	});

	it('says in place when it did not download', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('refused', 500));
		await setup({ query: '?contract=contract-3' });

		await pdf().click();

		await expect.element(testPage.getByText("The Signed PDF didn't download.")).toBeVisible();
	});

	it('is not offered to a contractor Doula, nor is a fee or an amount', async () => {
		await setup({
			query: '?contract=contract-3',
			session: sessionOf(['doula'], { isContractor: true }),
			props: {
				data: groupsOf({ signed: contractorItems.slice(2, 3) }),
				isQueueExpected: false,
				doulas: [],
				isRosterLanded: true
			}
		});

		await expect.element(row(/Quinn Bishop/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /Download/ })).not.toBeInTheDocument();
		await expect.element(testPage.getByText('$1,500.00')).not.toBeInTheDocument();
	});
});

describe('the reminder (#2951)', () => {
	it('is offered on a sent Contract that can be reminded', async () => {
		await setup({ query: '?contract=contract-2' });

		await expect.element(remind()).toBeVisible();
	});

	it('sends the reminder, then says so and takes the control away', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ status: 'sent', reminded: { at: '2026-11-15T15:00:00Z', by: 'Renata Alvarez' } }));
		await setup({ query: '?contract=contract-2' });

		await remind().click();

		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-2/contract/remind', { method: 'POST' });
		await expect.element(testPage.getByRole('status').filter({ hasText: `Reminder on its way to ${sentName}.` })).toBeVisible();
		await expect.element(remind()).not.toBeInTheDocument();
	});

	it('takes the control from another Sent Contract of the same Client', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ status: 'sent' }));
		const sibling = { ...item(1), contractId: 'contract-2b' };
		await setup({
			query: '?contract=contract-2',
			props: { ...ownerProperties, data: groupsOf({ 'not-signed': [item(1), sibling, item(0)] }) }
		});

		await remind().click();
		await expect.element(remind()).not.toBeInTheDocument();
	});

	it('says why in place when the reminder was refused', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('This Client was already emailed about a Contract today. You can send a reminder tomorrow.', 409));
		await setup({ query: '?contract=contract-2' });

		await remind().click();

		await expect.element(testPage.getByText('You can send a reminder tomorrow.', { exact: false })).toBeVisible();
	});

	it('says the reminder did not send when no reason came back', async () => {
		apiFetchWithSession.mockRejectedValue('offline');
		await setup({ query: '?contract=contract-2' });

		await remind().click();

		await expect.element(testPage.getByText("The reminder didn't send.")).toBeVisible();
	});

	it.each(['emailed_today', 'reminded_today'] as const)('says when to remind again on the button, with no sentence: %s', async (remindWithheld) => {
		await setup({
			query: '?contract=c',
			props: {
				...ownerProperties,
				data: groupsOf({
					'not-signed': [{ ...item(1), contractId: 'c', remindedOn: undefined, canRemind: false, canRemindOn: '2026-11-15', remindWithheld }]
				})
			}
		});

		await expect.element(testPage.getByRole('button', { name: 'Remind again Nov 15' })).toHaveAttribute('aria-disabled', 'true');
		await expect.element(testPage.getByText('Reminded', { exact: false })).not.toBeInTheDocument();
		await expect.element(testPage.getByText('The Client was emailed', { exact: false })).not.toBeInTheDocument();
	});

	it.each(withheldItems.map((entry) => [entry.remindWithheld!, entry.contractId]))('says in words why it is withheld: %s', async (_reason, contractId) => {
		await setup({
			query: `?contract=${contractId}`,
			props: { ...ownerProperties, data: groupsOf({ 'not-signed': withheldItems }) }
		});

		await expect.element(testPage.getByRole('button', { name: 'Send a reminder' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'Open record' })).toBeVisible();
	});
});

describe('the void request queue', () => {
	it('is the first group, a row for each request with who asked', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'To decide' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /Asked by Jamie Doula ?, Doula 11 days ago/ })).toHaveAttribute(
			'href',
			'/practices/practice-1/contracts?request=request-1'
		);
		await expect.element(testPage.getByRole('link', { name: /Asked by Joss Adeyemi today/ })).toBeVisible();
	});

	it('opens the first request in the panel, with why it was asked and the two answers', async () => {
		await setup();

		await expect.element(testPage.getByRole('link', { name: /Asked by Jamie Doula ?, Doula 11 days ago/ })).toHaveAttribute('aria-current', 'true');
		await expect.element(testPage.getByText(defined(queue.items[0]).reason)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Void this Contract' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Decline' })).toBeVisible();
	});

	it('opens the request the address names', async () => {
		await setup({ query: '?request=request-2' });

		await expect.element(testPage.getByRole('link', { name: /Asked by Joss Adeyemi today/ })).toHaveAttribute('aria-current', 'true');
		await expect.element(testPage.getByText('Jamie changed from birth to postpartum-only care.')).toBeVisible();
	});

	it('gives the Contract under a request the same two answers', async () => {
		await setup({ query: '?contract=contract-2' });

		await expect.element(testPage.getByText('Jamie changed from birth to postpartum-only care.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Decline' })).toBeVisible();
	});

	it('voids the Contract after asking, and reads the lists again', async () => {
		const onRetry = await setupAnswered();

		await testPage.getByRole('button', { name: 'Void this Contract' }).click();
		await expect.element(testPage.getByRole('heading', { name: 'Void this Contract for good?' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Void this Contract' }).last().click();

		await vi.waitFor(() => expect(onRetry).toHaveBeenCalled());
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-3/contract/void', { method: 'POST' });
		await expect.element(testPage.getByText(/’s Contract is void\./)).toBeVisible();
	});

	it('leads the void to its own page where the Contract has an open Invoice (#4433)', async () => {
		await setup({ query: '?request=request-2' });

		await expect
			.element(testPage.getByRole('link', { name: 'Void this Contract' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/eng-2/void-contract');
	});

	it('says when a void is refused, and leaves the request', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('Not allowed', 403));
		await setup();

		await testPage.getByRole('button', { name: 'Void this Contract' }).click();
		await testPage.getByRole('button', { name: 'Void this Contract' }).last().click();

		await expect.element(testPage.getByRole('alert')).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(testPage.getByRole('button', { name: 'Decline' })).toBeVisible();
	});

	it('declines with a reason, and asks for one first', async () => {
		const onRetry = await setupAnswered();

		await testPage.getByRole('button', { name: 'Decline' }).click();
		await testPage.getByRole('button', { name: 'Decline' }).last().click();
		await expect.element(testPage.getByText('Enter why this request is being declined')).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();

		await testPage.getByLabelText('Reason for declining').fill('The Contract is right.');
		await testPage.getByRole('button', { name: 'Decline' }).last().click();

		await vi.waitFor(() => expect(onRetry).toHaveBeenCalled());
		expect(apiFetchWithSession).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/eng-3/contract/void-request/request-1/decline',
			expect.objectContaining({ method: 'POST' })
		);
		await expect.element(testPage.getByText('Void request declined.')).toBeVisible();
	});

	it('names a former colleague who asked, and does not say they read the answer', async () => {
		await setup({ props: { ...ownerProperties, queue: { ...queue, items: [{ ...defined(queue.items[0]), requestedByName: FORMER_COLLEAGUE, requestedByRoles: [] }] } } });

		await expect.element(testPage.getByRole('link', { name: /Asked by a former colleague 11 days ago/ })).toBeVisible();
		await testPage.getByRole('button', { name: 'Decline' }).click();
		await expect.element(testPage.getByText('Say why. The reason stays on the Contract.')).toBeVisible();
	});

	it('refuses a reason that is too long, and shows what the server refused', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('Already decided', 409));
		await setup();

		await testPage.getByRole('button', { name: 'Decline' }).click();
		await testPage.getByLabelText('Reason for declining').fill('x'.repeat(121));
		await testPage.getByRole('button', { name: 'Decline' }).last().click();
		await expect.element(testPage.getByText('Use 120 characters or fewer for the reason')).toBeVisible();

		await testPage.getByLabelText('Reason for declining').fill('Fine');
		await testPage.getByRole('button', { name: 'Decline' }).last().click();
		await expect.element(testPage.getByRole('alert')).toBeVisible();
	});

	it('is not drawn when none is waiting, or for a reader who cannot decide one', async () => {
		await setup({ props: withoutRequests });

		await expect.element(testPage.getByRole('heading', { name: 'To decide' })).not.toBeInTheDocument();
	});

	it('says in place when it did not load, and tries only itself again', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse(queue));
		await setup({ props: { ...ownerProperties, queue: undefined, hasQueueFailed: true } });

		await expect.element(testPage.getByText("The void requests didn't load.")).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/contracts/void-requests');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'To decide' })).toBeVisible();
	});

	it('reads the next page under the Doula the first was read under (#4231)', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ ...queue, items: [] }));
		await setup({ props: { ...ownerProperties, queue: { ...queue, doula: 'staff-2', hasMore: true, nextCursor: 'next' } } });

		await testPage.getByRole('button', { name: 'Load more' }).first().click();

		await vi.waitFor(() =>
			expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/contracts/void-requests?doula=staff-2&cursor=next')
		);
	});

	it('tries again under the chosen Doula, and drops the answer when another is chosen (#4231)', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse(queue));
		await setup({ query: '?doula=staff-2', props: { ...ownerProperties, queue: undefined, hasQueueFailed: true } });
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'To decide' })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/contracts/void-requests?doula=staff-2');

		overridePage({ params: pageState.params, data: pageState.data, url: new URL(`${practiceUrl}?doula=staff-1`) });

		await expect.element(testPage.getByText("The void requests didn't load.")).toBeVisible();
	});

	it('leaves no request of the Doula before in the panel when the next read fails (#4231)', async () => {
		const screen = await setup();
		await expect.element(testPage.getByRole('button', { name: 'Decline' })).toBeVisible();

		await screen.rerender({ queue: undefined, hasQueueFailed: true });

		await expect.element(testPage.getByText("The void requests didn't load.")).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
	});

	it('stays failed when trying again fails', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse('no', 500));
		await setup({ props: { ...ownerProperties, queue: undefined, hasQueueFailed: true } });

		await testPage.getByRole('button', { name: 'Try again' }).click();

		await expect.element(testPage.getByText("The void requests didn't load.")).toBeVisible();
	});

	it('says while it loads', async () => {
		await setup({ props: { ...ownerProperties, queue: undefined } });

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Loading void requests' })).toBeInTheDocument();
	});

	it('reads the next page of requests, and says when that fails', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse('no', 500));
		await setup({ props: { ...ownerProperties, queue: { ...queue, hasMore: true, nextCursor: 'next' } } });

		await testPage.getByRole('button', { name: 'Load more' }).first().click();

		await expect.element(testPage.getByText("More void requests didn't load. Try again.")).toBeVisible();
	});
});

describe('who the list is narrowed to', () => {
	it('offers the Doula select to an Owner at a Practice with two Doulas, and goes to the one chosen', async () => {
		await setup({ session: sessionOf(['owner'], { hasOtherDoulas: true }) });

		await testPage.getByRole('combobox', { name: 'Doula' }).selectOptions('staff-2');

		expect(goto).toHaveBeenCalledWith('/practices/practice-1/contracts?doula=staff-2');
	});

	it('offers an employed Doula at a Practice with another Doula "Any Doula" and "You", and nobody else', async () => {
		await setup({
			session: sessionOf(['doula'], { hasOtherDoulas: true }),
			props: { data, isQueueExpected: false, doulas: [], isRosterLanded: true }
		});

		await expect.element(testPage.getByRole('combobox', { name: 'Doula' }).getByRole('option')).toHaveLength(2);
		await testPage.getByRole('combobox', { name: 'Doula' }).selectOptions('staff-1');
		expect(goto).toHaveBeenCalledWith('/practices/practice-1/contracts?mine=true');
	});

	it('offers no Doula select to a contractor Doula', async () => {
		await setup({
			session: sessionOf(['doula'], { isContractor: true, hasOtherDoulas: true }),
			props: { data, isQueueExpected: false, doulas: [], isRosterLanded: true }
		});

		await expect.element(testPage.getByRole('combobox', { name: 'Doula' })).not.toBeInTheDocument();
	});

	it('shows "You" where the address says mine=true, leaves it with "Any Doula", and keeps it on the links of the rows', async () => {
		const mine: ContractGroupsData = { ...data, isMine: true };
		await setup({
			query: '?mine=true',
			session: sessionOf(['doula'], { hasOtherDoulas: true }),
			props: { data: mine, isQueueExpected: false, doulas: [], isRosterLanded: true }
		});

		await expect.element(testPage.getByRole('combobox', { name: 'Doula' })).toHaveDisplayValue('You');
		await testPage.getByRole('combobox', { name: 'Doula' }).selectOptions('');
		expect(goto).toHaveBeenCalledWith('/practices/practice-1/contracts');
		await expect.element(row(/persephone/)).toHaveAttribute('href', '/practices/practice-1/contracts?mine=true&contract=contract-2');
	});
});

describe('a typed name', () => {
	it('is not offered while the book is short', async () => {
		await setup();

		await expect.element(testPage.getByRole('searchbox', { name: 'Find a Contract by Client' })).not.toBeInTheDocument();
	});

	it('is read again when the Doula changes', async () => {
		apiFetchWithSession.mockImplementation(listOrQueue([item(2)], noRequests));
		const book = longBook.component?.props as { data: ContractGroupsData };
		const screen = await setup({ props: { ...ownerProperties, ...book } });
		await testPage.getByRole('searchbox', { name: 'Find a Contract by Client' }).fill('quinn');
		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(4));

		await screen.rerender({ data: { ...book.data, doula: 'staff-2' } });

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(8));
		expect(sentJson(defined(apiFetchWithSession.mock.calls[7])[1])).toMatchObject({ search: 'quinn', doula: 'staff-2' });
	});

	it('is read by a POST per group, with the name and whose list it is in the body and in no address', async () => {
		apiFetchWithSession.mockImplementation(listOrQueue([item(2)], noRequests));
		const book = longBook.component?.props as { data: ContractGroupsData };
		await setup({ props: { ...ownerProperties, data: { ...book.data, doula: 'staff-2' } } });
		await testPage.getByRole('searchbox', { name: 'Find a Contract by Client' }).fill('quinn');

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(4));
		const views = apiFetchWithSession.mock.calls.filter(([path]) => path.endsWith('/contracts/list')).map(([, init]) => (sentJson(init) as { view: string }).view).toSorted((a, b) => a.localeCompare(b));
		expect(views).toEqual(['', 'signed', 'voided']);
		expect(defined(apiFetchWithSession.mock.calls[0])[0]).toBe('/api/practices/practice-1/contracts/list');
		expect(sentJson(defined(apiFetchWithSession.mock.calls[0])[1])).toMatchObject({ search: 'quinn', doula: 'staff-2' });
		const [, init] = defined(apiFetchWithSession.mock.calls.find(([path]) => path === '/api/practices/practice-1/contracts/void-requests/list'));
		expect(sentJson(init)).toMatchObject({ search: 'quinn', doula: 'staff-2', mine: false, cursor: '' });
	});

	it('narrows "To decide" and counts it, pages it under the name, and restores it once cleared (#4437)', async () => {
		const matched = { ...queue, items: [{ ...defined(queue.items[0]), requestId: 'found', clientName: 'Quinn Found' }], hasMore: true, nextCursor: 'next', total: 2 };
		apiFetchWithSession.mockImplementation(async (path, init) =>
			path.includes('void-requests') && (sentJson(init) as { cursor: string }).cursor ? jsonResponse(noRequests) : listOrQueue([item(2)], matched)(path)
		);
		await searchLongBookFor('quinn');

		await expect.element(row(/Quinn Found/)).toBeVisible();
		await expect.element(testPage.getByRole('status').getByText('3 Contracts, 2 to decide')).toBeInTheDocument();
		const waiting = new RegExp(defined(queue.items[0]).clientName);
		await expect.element(row(waiting)).not.toBeInTheDocument();

		apiFetchWithSession.mockClear();
		await testPage.getByRole('button', { name: 'Load more' }).first().click();
		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalled());
		expect(sentJson(defined(apiFetchWithSession.mock.calls[0])[1])).toMatchObject({ search: 'quinn', cursor: 'next' });

		await testPage.getByRole('button', { name: 'Clear search' }).first().click();
		await expect.element(row(/Quinn Found/)).not.toBeInTheDocument();
	});

	it('says what a search matched in one status, and no other', async () => {
		apiFetchWithSession.mockImplementation(listOrQueue([item(2)], noRequests));
		await searchLongBookFor('quinn');

		await expect.element(testPage.getByRole('status').getByText('3 Contracts', { exact: true })).toBeVisible();
		expect(testPage.getByRole('status').filter({ hasText: /\d Contracts?|Contracts match/ }).elements()).toHaveLength(1);
	});

	it('says nothing matched and clears the search', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse(pageOf([])));
		await searchLongBookFor('zzz');

		await expect.element(testPage.getByRole('paragraph').getByText('No Contracts match.')).toBeVisible();
		await expect.element(testPage.getByRole('status').getByText('No Contracts match')).toBeInTheDocument();
		await testPage.getByRole('button', { name: 'Clear search' }).last().click();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Signed', exact: true })).toBeVisible();
	});
});

describe('the count', () => {
	it('adds the totals of every group, past the rows drawn', async () => {
		const shown = groupsOf({});
		shown.groups.signed = { ...pageOf([item(2)]), total: 30 };
		shown.groups.voided = { ...pageOf([]), total: 4 };
		await setup({ props: { ...ownerProperties, data: shown } });

		await expect.element(testPage.getByRole('status').getByText('34 Contracts', { exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: '2 to decide' })).toBeVisible();
	});

	it('says one Contract', async () => {
		await setup({ props: { ...ownerProperties, data: groupsOf({ signed: [item(2)] }) } });

		await expect.element(testPage.getByRole('status').getByText('1 Contract', { exact: true })).toBeVisible();
	});
});

describe('the spreadsheet', () => {
	it('is offered to an Owner and not to a Doula', async () => {
		await setup();
		await expect.element(testPage.getByRole('button', { name: /Download CSV/ })).toBeVisible();
	});

	it('is not offered to a Doula', async () => {
		await setup({
			session: sessionOf(['doula']),
			props: { data, isQueueExpected: false, doulas: [], isRosterLanded: true }
		});
		await expect.element(testPage.getByRole('button', { name: /Download CSV/ })).not.toBeInTheDocument();
	});
});
