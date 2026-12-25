import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
// This route's ListPage (#491) needs the primitives registered, not just
// their CSS: <center-l max="none"> only lifts the default var(--measure) cap
// via the custom element's own attribute handling.
import '#lib/styles/app.css';
import Page from './CreditsScreen.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { data, fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The `page` this route reads comes from its own fixture (#596), so what
 * this spec renders and what the continuum sweep measures are one
 * description. `vi.mock` is hoisted above every import, so `pageState` is
 * declared empty and filled from the fixture once the imports have run --
 * the route reads `page.url` inside a `$derived`, not at module scope, so
 * the later write is seen. Same installation, through the same
 * `toPageState`, as `route-continuum.svelte.spec.ts`.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

// apiFetchWithSession is mocked only for the ledger's own reads (the
// "Load more" failure test below) -- this screen reads no role of its
// own (#1162), so nothing here answers a session fetch. The mocked
// `pageState` is reset before every test all the same, since tests
// render against it and it is module-level shared state.
beforeEach(() => {
	apiFetchWithSession.mockReset();
	sessionStorage.clear();
	Object.assign(pageState, toPageState(fixture));
});

const { practiceId } = fixture.params;
// request-1 names no Request this fixture describes -- the approval
// screen's own return path is a plain string this route only echoes back.
const approvalReturnPath = `/practices/${practiceId}/engagement-requests/request-1`;

// SIFERS setup() shared by every describe below: `overrides` is the one
// thing any of these tests varies from the fixture's own happy path
// (#285), spread over `data` per the fixture-departure rule.
async function renderBilling(overrides: Partial<typeof data> = {}) {
	await render(Page, { data: { ...data, ...overrides } });
}

describe('the way back to an approval an empty balance interrupted (#502)', () => {
	it('offers the remembered approval screen', async () => {
		sessionStorage.setItem('engagement-request-approval-return', approvalReturnPath);

		await renderBilling();

		await expect
			.element(testPage.getByRole('link', { name: 'Back to the request you were deciding' }))
			.toHaveAttribute('href', approvalReturnPath);
	});

	it('offers nothing when storage itself is unreachable, rather than failing the page', async () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('site data blocked');
		});

		await renderBilling();

		await expect
			.element(testPage.getByRole('link', { name: 'Back to the request you were deciding' }))
			.not.toBeInTheDocument();
		vi.restoreAllMocks();
	});

	it('offers nothing to somebody who came here on her own', async () => {
		await renderBilling();

		await expect
			.element(testPage.getByRole('link', { name: 'Back to the request you were deciding' }))
			.not.toBeInTheDocument();
	});
});

describe('what a Credit buys (#286)', () => {
	it('defaults the purchase form Quantity to 5, not 1', async () => {
		await renderBilling();

		await expect.element(testPage.getByLabelText('Credits to buy')).toHaveValue(5);
	});
});

describe('what Credits is', () => {
	it('says the balance as one figure and "left", named Credit balance for assistive technology', async () => {
		await renderBilling();

		await expect.element(testPage.getByText('Credit balance')).toBeInTheDocument();
		await expect.element(testPage.getByText('42', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText(/^42 left$/)).toBeVisible();
	});

	it('is titled Credits, not Billing', async () => {
		await renderBilling();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Credits' })).toBeVisible();
	});
});

describe('what a Credit costs (#285)', () => {
	it('states the unit price and the subtotal for the default quantity', async () => {
		await renderBilling();

		await expect.element(testPage.getByText('$20.00 each', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('$100.00, before New York sales tax')).toBeVisible();
	});

	it('tracks the subtotal as the quantity changes', async () => {
		await renderBilling();

		await testPage.getByLabelText('Credits to buy').fill('3');

		await expect.element(testPage.getByText('$60.00, before New York sales tax')).toBeVisible();
	});

	it('states the price checkout charges today, not a fixed $20.00', async () => {
		await renderBilling({ price: { unitAmountCents: 2500, currency: 'usd' } });

		await expect.element(testPage.getByText('$25.00 each', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('$125.00, before New York sales tax')).toBeVisible();
	});

	it('says nothing of a new price while none is announced', async () => {
		await renderBilling();

		await expect.element(testPage.getByText(/^From /)).not.toBeInTheDocument();
	});
});

describe('a rise in the price of a Credit that has been announced (#1834)', () => {
	it('states the new price and its date beside the price checkout charges until then', async () => {
		await renderBilling({ comingPrice: { unitAmountCents: 2500, currency: 'usd', effective: '2027-03-01' } });

		await expect
			.element(testPage.getByText('From Mar 1, 2027, one Credit costs $25.00. Until then, you pay $20.00.'))
			.toBeVisible();
		await expect.element(testPage.getByText('$100.00, before New York sales tax')).toBeVisible();
	});
});

describe('who may buy Credits (#257, #1162)', () => {
	/*
	 * One assertion, where there used to be four. This screen no longer
	 * reads a role: ADR-0008 admits Owner and Admin to the Credit balance
	 * and refuses a Doula, billing/mount.go declares that same
	 * OwnerAndAdmin seat on the balance read and the purchase, and
	 * +page.svelte draws a refused balance read itself -- so a session
	 * that could not buy meets that refusal and never renders this component.
	 * The three tests removed here wrote a Doula, an Admin and a roleless
	 * session onto the mocked page.data by hand and asserted a disabled
	 * button, describing a screen the route cannot serve (#1162). What is
	 * left is the one session that does reach it, finding the control
	 * usable -- which is what #257 was about.
	 */
	it('offers Buy Credits, enabled, to the session that reaches this screen', async () => {
		await renderBilling();

		await expect.element(testPage.getByRole('button', { name: 'Buy Credits' })).toBeEnabled();
	});
});

// #1228: the Quantity box's own `required min={1}` was the only refusal
// this form had -- StackedForm's `novalidate` (ADR-0021) takes it away.
describe('what an empty or zero Quantity refuses (#1228)', () => {
	it.each([
		['a zero quantity', '0'],
		['an emptied quantity', '']
	])('refuses %s through the summary, without starting checkout', async (_name, typed) => {
		await renderBilling();

		await testPage.getByLabelText('Credits to buy').fill(typed);
		await testPage.getByRole('button', { name: 'Buy Credits' }).click();

		expect(apiFetchWithSession).not.toHaveBeenCalled();
		await expect.element(testPage.getByText('Enter a quantity of 1 or more').first()).toBeVisible();
	});
});

describe('Credits history', () => {
	it('lists each entry as what it was, its day and the Credits it added or used', async () => {
		await renderBilling();

		const history = testPage.getByRole('list');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'History' })).toBeVisible();
		await expect.element(history.getByText('+20')).toBeVisible();
		expect(history.getByRole('listitem').elements()).toHaveLength(data.ledger.items.length);
	});

	it('opens the care a Credit was spent on, and gives an erased Client no name and no link', async () => {
		await renderBilling();

		const link = testPage.getByRole('link', { name: /^Work started, Anne-Marie/ });
		await expect.element(link).toBeVisible();
		await expect.element(link).toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1');
		expect(testPage.getByRole('link', { name: /Work started/ }).elements()).toHaveLength(1);
		await expect.element(testPage.getByText('Work started', { exact: true }).last()).toBeVisible();
	});

	it('says there is no history yet', async () => {
		await renderBilling({ ledger: { items: [], hasMore: false } });

		await expect.element(testPage.getByText("You haven't used or bought any Credits yet")).toBeVisible();
		expect(testPage.getByRole('list').elements()).toHaveLength(0);
	});

	it('adds the next page under the last and moves focus to its first entry', async () => {
		await renderBilling({ ledger: { ...data.ledger, hasMore: true, nextCursor: 'cursor-1' } });
		const before = data.ledger.items.length;

		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ ...data, ledger: { items: [{ origin: 'purchase', quantity: 7, createdAt: '2026-01-02T15:00:00Z' }], hasMore: false } })
		);
		await testPage.getByRole('button', { name: 'Load more' }).click();

		const items = testPage.getByRole('list').getByRole('listitem');
		await expect.element(items.nth(before)).toHaveFocus();
		await expect.element(items.nth(before)).toHaveTextContent(/\+7.*Purchase/);
		await expect.element(testPage.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
	});

	// #506: handleLoadMoreLedger used to return silently on a failed
	// response, leaving "Load more" clickable again with no feedback --
	// it must surface the failure instead, next to the existing rows.
	it('surfaces a "Load more" failure instead of swallowing it', async () => {
		await renderBilling({ ledger: { ...data.ledger, hasMore: true, nextCursor: 'cursor-1' } });
		await expect.element(testPage.getByText('+20')).toBeVisible();

		apiFetchWithSession.mockResolvedValueOnce(jsonResponse('the practice is gone', 403));
		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText('We could not load more ledger entries.')).toBeVisible();
		await expect.element(testPage.getByText('+20')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
	});
});

describe('a disputed purchase (#4320)', () => {
	it('says new work is paused and where to write while a dispute is open', async () => {
		await renderBilling({ disputes: [{ openedAt: '2026-03-04T15:00:00Z', state: 'open', amountCents: 10_000 }] });

		await expect.element(testPage.getByText('$100.00 purchase, open')).toBeVisible();
		await expect.element(testPage.getByText('New work is paused')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Write to hello@doula.cloud' }))
			.toHaveAttribute('href', 'mailto:hello@doula.cloud');
	});

	it('keeps a closed dispute as a fact and says nothing about a pause', async () => {
		await renderBilling({
			disputes: [{ openedAt: '2026-03-04T15:00:00Z', closedAt: '2026-04-04T15:00:00Z', state: 'lost', amountCents: 10_000 }]
		});

		await expect.element(testPage.getByText('$100.00 purchase, lost')).toBeVisible();
		await expect.element(testPage.getByText(/Opened .*, closed /)).toBeVisible();
		await expect.element(testPage.getByText('New work is paused')).not.toBeInTheDocument();
	});

	it('draws no Disputes heading where there has been none', async () => {
		await renderBilling();

		await expect.element(testPage.getByRole('heading', { name: 'History' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Disputes' })).not.toBeInTheDocument();
	});
});
