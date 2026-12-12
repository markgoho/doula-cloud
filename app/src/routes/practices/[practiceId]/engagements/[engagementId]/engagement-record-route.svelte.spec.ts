import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './EngagementScreen.svelte';
import '#lib/styles/app.css';
import { toPageState } from '../../../../routeFixture.js';
import { detail as fixtureDetail, fixture, session } from './page.fixture.js';
import { goto } from '$app/navigation';
import { pageState } from '#testing/routePage.js';
import { followTheRecordAddress, openSection } from '#testing/recordAddress.svelte.js';
// jscpd:ignore-start -- the sibling Engagement specs' mock preamble: vi.mock is hoisted per file, so each spec writes its own
if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));
followTheRecordAddress(goto);

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
// jscpd:ignore-end
vi.mock('#lib/pushRefresh.js', () => ({ subscribeToThreadPushMessages: vi.fn(() => vi.fn()) }));

const owner = { ...session, staffId: 'staff-1', roles: ['owner'], isContractor: false };

async function renderWith(detail: Record<string, unknown>, respond: (path: string) => Response | undefined) {
	await testPage.viewport(3200, 900);
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(respond(path) ?? jsonResponse('not available', 403))
	);
	await render(Page, { data: { ...fixtureDetail, ...detail, session: owner } });
}

describe('a record whose reads are refused (#2755)', () => {
	it('says the Doula fees could not be loaded when the read is refused, not that no Doula has a fee', async () => {
		await renderWith({ hasDoulaFees: true }, () => {});
		await openSection('Doula fees', fixtureDetail.clientDisplayName);

		await expect.element(testPage.getByText('We could not load the Doula fees.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
		expect(testPage.getByText('No Doula on this work has an agreed fee.').elements()).toHaveLength(0);
	});

	it("says the Client's details could not be loaded, and reads them again on Try again", async () => {
		await renderWith({}, () => {});
		await openSection('Details', fixtureDetail.clientDisplayName);

		await expect.element(testPage.getByText("We could not load the Client's details.")).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		expect(apiFetchWithSession.mock.calls.filter(([path]) => String(path).includes('/clients/')).length).toBeGreaterThan(1);
	});
});

describe('the header strip (#2755)', () => {
	it('names the Doulas whose work ended on a completed record', async () => {
		await renderWith(
			{ status: 'completed', statusMoves: [], doulas: [], pastDoulas: ['Lena Vasquez', 'Priya Raman'], canAttachSelf: false },
			() => {}
		);

		await expect.element(testPage.getByText('Lena Vasquez')).toBeVisible();
		await expect.element(testPage.getByText('Priya Raman', { exact: true })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Change the Doulas' }).elements()).toHaveLength(0);
	});

	it('names what each Change changes', async () => {
		await renderWith({ dueDate: '2027-01-01', birthOutcome: undefined, pregnancyEndedOn: undefined }, () => {});

		await expect.element(testPage.getByRole('button', { name: 'Change the due date' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Change the due date' })).toHaveAccessibleDescription('Pregnancy');
	});

	it('says when to end care on the Button and in its dialog', async () => {
		await renderWith({ status: 'active', statusMoves: ['completed'] }, () => {});

		const hint = `Do this when your work with ${fixtureDetail.clientDisplayName} is over, after the last postpartum Visit.`;
		await expect.element(testPage.getByRole('button', { name: 'Mark care complete' })).toHaveAccessibleDescription(`Care phase ${hint}`);
		await testPage.getByRole('button', { name: 'Mark care complete' }).click();
		await expect.element(testPage.getByRole('dialog').getByText(hint)).toBeVisible();
	});
});
