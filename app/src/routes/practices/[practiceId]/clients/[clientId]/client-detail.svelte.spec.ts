import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { ClientDetail, RecordActivityPage } from '#lib/clientDetail.js';
import type { EraseEligibility } from '#lib/clientErasure.js';
import { gotoWithOutcome } from '#lib/outcome.js';
import { holdChangeFocus } from '#lib/changeFocus.js';
import { rememberOpenedFromSearch } from '#lib/clientSearchStore.js';
import Page from './+page.svelte';
import { installRecordPage } from './clientRecord.testing.js';
import { apiFetchWithSession, goto, pageState } from '#testing/routePage.js';
import { activityPage, detail as baseDetail, lastActivityPage, notesPage } from './clientRecord.fixture.js';
import { fixture } from './page.fixture.js';

installRecordPage();

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/routePage.js'));

const navigation = vi.hoisted(() => ({
	afterNavigate: undefined as ((navigation: { from: { url: URL | undefined } | undefined }) => void) | undefined
}));
vi.mock('$app/navigation', async () => ({
	...(await import('#testing/routePage.js')),
	afterNavigate: (callback: (navigation: { from: { url: URL | undefined } | undefined }) => void) => {
		navigation.afterNavigate = callback;
	}
}));

const { practiceId, clientId } = fixture.params;
const sessionOf = (roles: string[], extra: Record<string, unknown> = {}) => ({
	practiceId,
	staffId: 'staff-1',
	practiceName: 'Riverside Doula Collective',
	roles,
	isContractor: false,
	timezone: 'America/New_York',
	...extra
});

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	sessionStorage.clear();
	pageState.url = new URL(fixture.url);
});

interface SetupOptions {
	overrides?: Partial<ClientDetail>;
	roles?: string[];
	isOwner?: boolean;
	isContractor?: boolean;
	hasSecondFactor?: boolean;
	hasMultipleDoulas?: boolean;
	activity?: RecordActivityPage;
	activityStatus?: number;
	detailStatus?: number;
	detailError?: Error;
	eligibility?: EraseEligibility;
	hold?: Record<string, unknown>;
	eligibilityStatus?: number;
	eligibilityError?: Error;
	more?: RecordActivityPage;
	moreStatus?: number;
	postStatus?: number;
}

async function setup({
	overrides = {},
	roles = ['doula'],
	isOwner = false,
	isContractor = false,
	hasSecondFactor = true,
	hasMultipleDoulas,
	activity = activityPage,
	activityStatus = 200,
	detailStatus = 200,
	detailError,
	eligibility = { unsettledInvoices: [] },
	hold = { held: false },
	eligibilityStatus = 200,
	eligibilityError,
	more ={ items: [], hasMore: false },
	moreStatus = 200,
	postStatus = 200
}: SetupOptions = {}) {
	await testPage.viewport(1440, 900);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (path === '/api/staff/session') return Promise.resolve(jsonResponse({ staffId: 'staff-1' }));
		if (path.endsWith('/portal-invite')) return Promise.resolve(jsonResponse({}, postStatus));
		if (path.endsWith('/erasure-hold/finish')) return Promise.resolve(jsonResponse({ held: false }));
		if (path.endsWith('/erasure-hold')) return Promise.resolve(jsonResponse(hold));
		if (path.endsWith('/erasure')) {
			if (eligibilityError && init?.method !== 'POST') return Promise.reject(eligibilityError);
			return Promise.resolve(
				init?.method === 'POST'
					? jsonResponse({ erasedAt: '2026-12-02T15:00:00Z' })
					: jsonResponse(eligibility, eligibilityStatus)
			);
		}
		if (path.includes('/notes')) return Promise.resolve(jsonResponse(notesPage));
		if (path.includes('/activity?cursor=')) return Promise.resolve(jsonResponse(more, moreStatus));
		if (path.endsWith('/activity')) return Promise.resolve(jsonResponse(activity, activityStatus));
		if (path.includes('/engagement-requests/') || path.includes('/requests/')) return Promise.resolve(jsonResponse({}));
		if (detailError) return Promise.reject(detailError);
		return Promise.resolve(jsonResponse({ ...baseDetail, ...overrides }, detailStatus));
	});
	pageState.data = { session: sessionOf(roles, hasMultipleDoulas === undefined ? {} : { hasMultipleDoulas }) };
	return render(Page, {
		data: { isContractor, isOwner, hasSecondFactor, session: sessionOf(roles, hasMultipleDoulas === undefined ? {} : { hasMultipleDoulas }) }
	});
}

function atSection(id: string) {
	pageState.url = new URL(`${fixture.url}#${id}`);
}

const heading = (name: string) => testPage.getByRole('heading', { level: 1, name });
const section = (name: string) => testPage.getByRole('link', { name, exact: false });

describe('the record header', () => {
	it('names her by her preferred name in the heading, the section list and the sections alike, for a contractor too', async () => {
		atSection('details');
		await setup({ overrides: { preferredName: 'Mo' }, isContractor: true });

		await expect.element(heading('Mo Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByRole('navigation', { name: 'Mo Ochieng-Whitfield' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Who Mo is' })).toBeVisible();
		expect(document.title).toMatch(/^Mo Ochieng-Whitfield/);
	});

	it('names the person in full and draws the four facts', async () => {
		await setup();

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		expect(testPage.getByRole('link', { name: /Client record$/ }).elements()).toHaveLength(0);
		await expect.element(testPage.getByText('Birth, Active')).toBeVisible();
		await expect.element(testPage.getByText('Postpartum, Intake')).toBeVisible();
		await expect.element(testPage.getByText('Client since')).toBeVisible();
		await expect.element(testPage.getByText('Jul 2026')).toBeVisible();
		await expect.element(testPage.getByText('12 days overdue').first()).toBeVisible();
	});

	it('gives the call link and Start new work, and a back link named Clients', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Call Persephone, (585) 555-0101' }))
			.toHaveAttribute('href', 'tel:+15855550101');
		await expect
			.element(testPage.getByRole('link', { name: 'Start new work' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/${clientId}/engagement-requests/new`);
		await expect.element(testPage.getByRole('link', { name: 'Clients' })).toBeVisible();
	});

	it('names Find or add a Client as the way back when the record was opened from a search', async () => {
		rememberOpenedFromSearch(practiceId, clientId);
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Find or add a Client' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/search`);
	});

	it('forgets the search origin once the reader came from the list', async () => {
		rememberOpenedFromSearch(practiceId, clientId);
		await setup();
		navigation.afterNavigate?.({ from: { url: new URL(`https://example.test/practices/${practiceId}/clients?filter=mine&q=pat`) } });

		await expect.element(testPage.getByRole('link', { name: 'Clients' })).toHaveAttribute('href', `/practices/${practiceId}/clients?filter=mine`);
		navigation.afterNavigate?.({ from: undefined });
	});

	it('keeps the plain list link when the page before has no address', async () => {
		await setup();
		navigation.afterNavigate?.({ from: { url: undefined } });

		await expect.element(testPage.getByRole('link', { name: 'Clients' })).toHaveAttribute('href', `/practices/${practiceId}/clients?mine=true`);
	});

	it('hands the held Name back when the list link is followed', async () => {
		await setup();
		navigation.afterNavigate?.({ from: { url: new URL(`https://example.test/practices/${practiceId}/clients?filter=mine`) } });

		await testPage.getByRole('link', { name: 'Clients' }).click();

		expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients?filter=mine`, expect.anything());
	});

	it('draws no Start new work for a contractor, and no money', async () => {
		await setup({
			isContractor: true,
			overrides: { can: { changeDetails: true, startWork: false, join: false }, owed: undefined, engagements: baseDetail.engagements.map((piece) => ({ ...piece, owedCents: undefined, overdueCents: undefined })) }
		});

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Owed', { exact: true })).not.toBeInTheDocument();
	});

	it('draws no Doula fact on a Practice of one', async () => {
		await setup({ hasMultipleDoulas: false });

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByText('Doula', { exact: true })).not.toBeInTheDocument();
	});

	it('says Erased with the day for an erased record, and offers no moves', async () => {
		await setup({
			isOwner: true,
			roles: ['owner'],
			overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z' }
		});

		await expect.element(testPage.getByText('Erased Dec 2, 2026')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: /^Call / })).not.toBeInTheDocument();
	});
});

describe('the sections', () => {
	it('lists six sections for an Owner and five for anyone else, by addresses without the name', async () => {
		await setup({ isOwner: true, roles: ['owner'] });

		for (const [label, id] of [
			['Care', 'care'],
			['Details', 'details'],
			['Practice questions', 'practice-questions'],
			['Notes', 'notes'],
			['Activity', 'activity'],
			['Erase data', 'erase-data']
		]) {
			await expect.element(testPage.getByRole('navigation').getByRole('link', { name: label })).toHaveAttribute('href', `#${id}`);
		}
	});

	it('lists Notes between Practice questions and Activity for a contractor too', async () => {
		await setup({ isContractor: true });

		const names = testPage.getByRole('navigation').getByRole('link');
		await expect.element(names.nth(2)).toHaveTextContent('Practice questions');
		await expect.element(names.nth(3)).toHaveTextContent('Notes');
		await expect.element(names.nth(4)).toHaveTextContent('Activity');
	});

	it('lists Consultation requests after Notes when the Client was added from one', async () => {
		await setup({
			overrides: { consultationRequests: [{ requestId: 'request-1', receivedAt: '2026-11-03T15:00:00Z' }] }
		});

		const names = testPage.getByRole('navigation').getByRole('link');
		await expect.element(names.nth(3)).toHaveTextContent('Notes');
		await expect.element(names.nth(4)).toHaveTextContent('Consultation requests');
		await expect.element(names.nth(5)).toHaveTextContent('Activity');
	});

	it('draws no Consultation requests line when the Client was added from none', async () => {
		await setup();

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await expect.element(section('Consultation requests')).not.toBeInTheDocument();
	});

	it('draws no Erase data line for a Doula', async () => {
		await setup();

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await expect.element(section('Erase data')).not.toBeInTheDocument();
	});

	it('opens Details on a bare address when there is no care', async () => {
		await setup({ overrides: { engagements: [], owed: undefined, requests: { waiting: [], refused: [] } } });

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Details' })).toBeVisible();
		await expect.element(testPage.getByText('No care yet. Start new work with Persephone when the Practice takes it on.')).not.toBeVisible();
	});

	it('maps an old address onto the section that holds what it named', async () => {
		pageState.url = new URL(`${fixture.url}#history`);
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Activity' })).toBeVisible();
	});

	it('marks Care red for an Invoice overdue, and Details red for an invite that was not delivered', async () => {
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Care, an Invoice overdue' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Details, invite not delivered' })).toBeVisible();
	});

	it('marks Care amber for an unsent Contract, and for work waiting on an Owner', async () => {
		await setup({
			roles: ['owner'],
			overrides: { engagements: baseDetail.engagements.map((piece) => ({ ...piece, overdueCents: 0 })) }
		});

		await expect.element(testPage.getByRole('link', { name: 'Care, a Contract not sent' })).toBeVisible();
	});

	it('marks Care amber for work waiting on a decision', async () => {
		await setup({
			roles: ['admin'],
			overrides: {
				engagements: [],
				owed: undefined
			}
		});

		await expect.element(testPage.getByRole('link', { name: 'Care, work waiting for a decision' })).toBeVisible();
	});
});

describe('Care', () => {
	it('links each piece of care to its record and says its facts', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Birth', exact: true }).first())
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-1`);
		await expect.element(testPage.getByText('Drafted, not sent')).toBeVisible();
		await expect.element(testPage.getByText('Signed Mar 9, 2025')).toBeVisible();
		await expect.element(testPage.getByText('No Doula yet').first()).toBeVisible();
		await expect.element(testPage.getByText('Voided by erasure')).not.toBeInTheDocument();
	});

	it('words a loss and a voided Contract in the Engagement record words', async () => {
		await setup({
			overrides: {
				engagements: [
					{
						...baseDetail.engagements[2]!,
						birthOutcome: 'loss',
						pregnancyEndedOn: '2025-09-02',
						contract: { state: 'voided', voidedByErasure: true }
					}
				]
			}
		});

		await expect.element(testPage.getByText('The pregnancy ended without a living baby, Sep 2, 2025')).toBeVisible();
		await expect.element(testPage.getByText('Voided by erasure')).toBeVisible();
		await expect.element(testPage.getByText(/postpartum$/)).not.toBeInTheDocument();
	});

	it('draws the empty state with Start new work, and a plain line for a contractor', async () => {
		atSection('care');
		await setup({ overrides: { engagements: [], owed: undefined, requests: { waiting: [], refused: [] } } });
		await expect.element(testPage.getByText('No care yet. Start new work with Persephone when the Practice takes it on.')).toBeVisible();
	});

	it('gives each waiting request its own Withdraw for the requester, and keeps the place after one is withdrawn', async () => {
		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Withdraw the birth request' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Withdraw the postpartum request' })).not.toBeInTheDocument();
		await testPage.getByRole('button', { name: 'Withdraw the birth request' }).click();

		await expect.element(testPage.getByText('Birth request withdrawn.')).toBeVisible();
		await expect.element(testPage.getByText('Waiting for approval')).toBeVisible();
	});

	it('keeps the waiting status alone in the strip and gives the day its own row beside who asked', async () => {
		await setup();

		await expect.element(testPage.getByText('Waiting for approval').first()).toBeVisible();
		await expect.element(testPage.getByText('Waiting for approval asked').first()).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Asked by').first()).toBeVisible();
		await expect.element(testPage.getByText('Asked', { exact: true }).first()).toBeVisible();
		await expect.element(testPage.getByText('Dec 2', { exact: true }).first()).toBeVisible();
	});

	it('shows the due date the waiting request was asked with, and calls the reader "You" where she asked or refused', async () => {
		await setup();

		await expect.element(testPage.getByText(/^May 10, 2027/)).toBeVisible();
		await expect.element(testPage.getByText('You', { exact: true }).nth(0)).toBeVisible();
		await expect.element(testPage.getByText('You', { exact: true }).nth(1)).toBeVisible();
	});

	it('names the Doula asked for on the one waiting request that chose her, and draws no row on the other', async () => {
		await setup();

		await expect.element(testPage.getByText('Doula asked for')).toBeVisible();
		await expect.element(testPage.getByText('Bartholomew Fitzgerald-Montgomery Okonkwo-Delacroix')).toBeVisible();
	});

	it('says a withdraw failed and keeps the card', async () => {
		await setup();
		apiFetchWithSession.mockImplementation((path: string) =>
			path.includes('/requests/') || path.includes('/engagement-requests/')
				? Promise.reject(new Error('refused'))
				: Promise.resolve(jsonResponse(baseDetail))
		);

		await testPage.getByRole('button', { name: 'Withdraw the birth request' }).click();

		await expect.element(testPage.getByText('We could not withdraw the birth request. Try again.')).toBeVisible();
	});

	it('offers an Owner or Admin the way to decide a waiting request', async () => {
		await setup({ roles: ['admin'] });

		await expect
			.element(testPage.getByRole('link', { name: 'Approve or refuse the birth request' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagement-requests/request-1`);
	});

	it('draws a refused request with who refused it and why', async () => {
		await setup();

		await expect.element(testPage.getByText('The Practice has no Doula free in January to take this on.')).toBeVisible();
	});
});

describe('Details', () => {
	it('names each blank value as an Add link and has no Change on that row', async () => {
		atSection('details');
		await setup({
			overrides: { familyName: '', preferredName: '', dateOfBirth: '', email: '', phone: '', addressLine1: '', addressLocality: '', addressRegion: '', addressPostalCode: '' }
		});

		for (const words of ['Add a family name', 'Add a preferred name', 'Add a date of birth', 'Add an email address', 'Add a phone number', 'Add an address']) {
			await expect.element(testPage.getByRole('link', { name: words })).toBeVisible();
		}
		const details = `/practices/${practiceId}/clients/${clientId}/details`;
		await expect
			.element(testPage.getByRole('link', { name: 'Add a preferred name' }))
			.toHaveAttribute('href', `${details}?step=name&field=details-preferred-name`);
		await expect
			.element(testPage.getByRole('link', { name: 'Add a family name' }))
			.toHaveAttribute('href', `${details}?step=name&field=details-family-name`);
		await expect
			.element(testPage.getByRole('link', { name: 'Add a date of birth' }))
			.toHaveAttribute('href', `${details}?step=date-of-birth`);
		await expect
			.element(testPage.getByRole('link', { name: "Add Persephone's details" }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/${clientId}/details`);
	});

	it('gives an email link, a map link and a Change on filled rows', async () => {
		atSection('details');
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Write an email to Persephone' }))
			.toHaveAttribute('href', 'mailto:persephone@example.test');
		await expect
			.element(testPage.getByRole('link', { name: /Open in Google Maps/ }))
			.toHaveAttribute('href', expect.stringContaining('https://www.google.com/maps/search/?api=1&query='));
		await expect
			.element(testPage.getByRole('link', { name: 'Change' }).first())
			.toHaveAttribute('href', `/practices/${practiceId}/clients/${clientId}/details?step=name`);
	});

	it('gives a text link beside the phone number, and keeps its Change', async () => {
		atSection('details');
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Send a text to Persephone' }))
			.toHaveAttribute('href', 'sms:+15855550101');
		await expect.element(testPage.getByRole('link', { name: 'Change phone number' })).toBeVisible();
	});

	it('draws no text link with no phone number on file', async () => {
		atSection('details');
		await setup({ overrides: { phone: '' } });

		await expect.element(testPage.getByRole('link', { name: 'Add a phone number' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /Send a text/ })).not.toBeInTheDocument();
	});

	it('shows Not given on a blank row that cannot be edited', async () => {
		atSection('details');
		await setup({ overrides: { can: { changeDetails: false, startWork: false, join: false }, familyName: '' } });

		await expect.element(testPage.getByText('Not given').first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Change' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: "Add Persephone's details" })).not.toBeInTheDocument();
	});

	it('draws no Find the other record when the read does not allow a join', async () => {
		atSection('details');
		await setup({ roles: ['owner'], isOwner: true, overrides: { can: { changeDetails: true, startWork: true, join: false } } });

		await expect.element(testPage.getByRole('link', { name: 'Change' }).first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Find the other record' })).not.toBeInTheDocument();
	});

	it('draws Find the other record when the read allows a join', async () => {
		atSection('details');
		await setup({ roles: ['doula'] });

		await expect.element(testPage.getByRole('link', { name: 'Find the other record' })).toBeVisible();
	});

	it('draws no Start new work when the read does not allow it', async () => {
		await setup({ roles: ['owner'], isOwner: true, overrides: { can: { changeDetails: true, startWork: false, join: false } } });

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).not.toBeInTheDocument();
	});

	it('draws nothing to change when the read carries no permissions', async () => {
		atSection('details');
		await setup({ overrides: { can: undefined } });

		await expect.element(testPage.getByText('Not given').first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Change' })).not.toBeInTheDocument();
	});

	it('draws no Add details button once all seven details are given', async () => {
		atSection('details');
		await setup({
			overrides: {
				familyName: 'Ochieng-Whitfield',
				preferredName: 'Persy',
				dateOfBirth: '1990-01-02',
				email: 'persephone@example.test',
				phone: '5855550101',
				addressLine1: '1 Main St',
				addressLocality: 'Rochester',
				addressRegion: 'NY',
				addressPostalCode: '14604'
			}
		});

		await expect.element(testPage.getByRole('link', { name: 'Change' }).first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: "Add Persephone's details" })).not.toBeInTheDocument();
		await expect.element(testPage.getByText('details given.')).not.toBeInTheDocument();
	});

	it.each([
		['accepted', undefined, false, 'Signed in to the portal'],
		['invited', 'sent', false, 'Invited, not accepted yet'],
		['expired', undefined, false, 'Invite expired'],
		['revoked', undefined, false, 'Invite withdrawn'],
		['refused', undefined, false, 'Invite refused: signs in through another record'],
		['unlinked', undefined, false, 'Portal access removed']
	] as const)('reads %s as %s', async (portalInviteStatus, portalInviteDelivery, emailSuppressed, words) => {
		atSection('details');
		await setup({ roles: ['owner'], isOwner: true, overrides: { portalInviteStatus, portalInviteDelivery, emailSuppressed } });

		await expect.element(testPage.getByText(words)).toBeVisible();
	});

	it.each([
		['accepted', 'Signed in to the portal Oct 3'],
		['invited', 'Invited Oct 1, not accepted yet'],
		['expired', 'Invite expired Oct 8']
	] as const)('names the day a %s invite reached', async (portalInviteStatus, words) => {
		atSection('details');
		await setup({
			roles: ['owner'],
			isOwner: true,
			overrides: {
				portalInviteStatus,
				portalInviteDelivery: undefined,
				emailSuppressed: false,
				portalInvite: { sentAt: '2026-10-01T15:00:00Z', acceptedAt: '2026-10-03T15:00:00Z', expiresAt: '2026-10-08T15:00:00Z' }
			}
		});

		await expect.element(testPage.getByText(words)).toBeVisible();
	});

	it('says a bounced invite and offers the address and Send again', async () => {
		atSection('details');
		await setup({ roles: ['owner'], isOwner: true, overrides: { emailSuppressed: false } });

		await expect.element(testPage.getByText('The email to this address bounced. Check the address, then send again.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Change the email address' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Send again' })).toBeVisible();
	});

	it('says a blocked address, links to Blocked email addresses and offers no Send', async () => {
		atSection('details');
		await setup({ roles: ['owner'], isOwner: true });

		await expect.element(testPage.getByText('This address refused mail from DoulaCloud.')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: /Blocked email addresses/ }))
			.toHaveAttribute('href', `/practices/${practiceId}/settings/blocked-addresses`);
		await expect.element(testPage.getByRole('button', { name: 'Send again' })).not.toBeInTheDocument();
	});

	it.each([
		[{ email: '' }, 'Not invited. Add an email address first.'],
		[{ engagements: [] }, 'Not invited. An invite is sent once work starts.'],
		[{}, 'Not invited']
	] as [Partial<ClientDetail>, string][])('reads a person never invited with %j', async (overrides, words) => {
		atSection('details');
		await setup({
			roles: ['owner'],
			isOwner: true,
			overrides: { portalInviteStatus: undefined, portalInviteDelivery: undefined, emailSuppressed: false, ...overrides }
		});

		await expect.element(testPage.getByText(words)).toBeVisible();
	});

	it('sends an invite and says when, then names a refusal', async () => {
		atSection('details');
		await setup({
			roles: ['owner'],
			isOwner: true,
			overrides: { portalInviteStatus: 'expired', portalInviteDelivery: undefined, emailSuppressed: false }
		});
		await testPage.getByRole('button', { name: 'Send again' }).click();
		await expect.element(testPage.getByText(/^Sent .*\.$/)).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/practices/${practiceId}/engagements/engagement-2/portal-invite`, { method: 'POST' });
	});

	it('says an invite was refused', async () => {
		atSection('details');
		await setup({
			roles: ['owner'],
			isOwner: true,
			postStatus: 500,
			overrides: { portalInviteStatus: 'expired', portalInviteDelivery: undefined, emailSuppressed: false }
		});
		await testPage.getByRole('button', { name: 'Send again' }).click();

		await expect.element(testPage.getByText('We could not send the invite. Try again.')).toBeVisible();
	});

	it('offers an Owner or Admin the way to find the other record', async () => {
		atSection('details');
		await setup({ roles: ['admin'] });

		await expect
			.element(testPage.getByRole('link', { name: 'Find the other record' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/search?for=${clientId}`);
	});

	it('counts what is given, the three name rows included', async () => {
		atSection('details');
		await setup({ overrides: { dateOfBirth: '', preferredName: '', resolvedFields: [] } });

		await expect.element(testPage.getByText('Preferred name', { exact: true })).toBeVisible();
		const labels = new Set(['Given name', 'Family name', 'Preferred name', 'Date of birth', 'Email address', 'Phone number', 'Address']);
		const drawn = [...document.querySelectorAll('dl .row')].filter((row) => labels.has(row.querySelector('dt')!.textContent!.trim()));
		const filled = drawn.filter((row) => !/Add an? /.test(row.textContent!));
		expect(drawn).toHaveLength(labels.size);
		await expect
			.element(testPage.getByText(`${filled.length} of ${drawn.length} details given.`))
			.toBeVisible();
	});

	it('counts only the rows it draws, with the Practice asking questions of its own', async () => {
		atSection('details');
		await setup({ overrides: { dateOfBirth: '', preferredName: '' } });

		await expect.element(testPage.getByText(/^\d of 7 details given\.$/)).toBeVisible();
	});

	it('names the row each Change changes', async () => {
		atSection('details');
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Change given name' })).toHaveTextContent('Change');
		await expect.element(testPage.getByRole('link', { name: 'Change phone number' })).toBeVisible();
	});
});

describe('Practice questions', () => {
	it('names the Practice, the unanswered questions and the archived one', async () => {
		atSection('practice-questions');
		await setup();

		await expect.element(testPage.getByText('The questions Riverside Doula Collective asks about every Client.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add an answer: Pronouns' })).toBeVisible();
		await expect.element(testPage.getByText('No longer asked')).toBeVisible();
		await expect.element(testPage.getByText("Your Practice no longer asks this. Persephone's answer is kept.")).toBeVisible();
	});

	it('counts its own questions, apart from the Details section', async () => {
		atSection('practice-questions');
		await setup();

		await expect.element(testPage.getByText('1 of 2 questions answered.')).toBeVisible();
	});

	it('says no count once every question is answered', async () => {
		atSection('practice-questions');
		await setup({
			overrides: { resolvedFields: [{ fieldId: 'a', type: 'short_text', label: 'One', value: 'x' }] }
		});

		await expect.element(testPage.getByText('The questions Riverside Doula Collective asks about every Client.')).toBeVisible();
		await expect.element(testPage.getByText(/questions answered/)).not.toBeInTheDocument();
	});

	it('words several archived answers in the plural', async () => {
		atSection('practice-questions');
		await setup({
			overrides: {
				resolvedFields: [
					{ fieldId: 'a', type: 'short_text', label: 'One', value: 'x', note: 'n' },
					{ fieldId: 'b', type: 'short_text', label: 'Two', value: 'y', note: 'n' }
				]
			}
		});

		await expect.element(testPage.getByText("Your Practice no longer asks these. Persephone's answers are kept.")).toBeVisible();
	});

	it('offers an Admin Add a question when there are none, and nobody else', async () => {
		atSection('practice-questions');
		await setup({ roles: ['admin'], overrides: { resolvedFields: [] } });
		await expect.element(testPage.getByText('Your Practice asks no questions of its own yet.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a question' })).toBeVisible();
	});

	it('offers a Doula no Add a question', async () => {
		atSection('practice-questions');
		await setup({ overrides: { resolvedFields: [] } });

		await expect.element(testPage.getByText('Your Practice asks no questions of its own yet.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a question' })).not.toBeInTheDocument();
	});

	it('reads Erased on the Client sign-in row of an erased record, and offers no invite', async () => {
		atSection('details');
		await setup({ overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z', email: '' } });

		await expect.element(testPage.getByText('Not invited. Add an email address first.')).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: 'Send an invite' })).not.toBeInTheDocument();
		const row = testPage.getByText('Client sign-in', { exact: true }).element().closest('.row, div')!;
		expect(row.textContent).toContain('Erased');
	});

	it('draws no text link on an erased record that still holds a phone number', async () => {
		atSection('details');
		await setup({ overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z' } });

		await expect.element(testPage.getByText('Client sign-in', { exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /Send a text/ })).not.toBeInTheDocument();
	});

	it('reads Erased on an erased record', async () => {
		atSection('practice-questions');
		await setup({ overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z' } });

		await expect.element(testPage.getByText('Erased').first()).toBeVisible();
	});
});

describe('Activity', () => {
	it('says what changed, by whom, from which record, and the joined sentence', async () => {
		atSection('activity');
		await setup();

		await expect.element(testPage.getByText('Record added')).toBeVisible();
		await expect.element(testPage.getByText('Birth work asked for')).toBeVisible();
		await expect
			.element(testPage.getByText('Date of birth, phone number and address changed. Answers changed: Pronouns, Consents to photos at the birth, Planned setting and 1 more'))
			.toBeVisible();
		await expect.element(testPage.getByText('Details changed (erased since) (on the record that was closed)')).toBeVisible();
		await expect
			.element(testPage.getByText("Persephone's record was joined with another record, most recently on Jun 14, 2026 by Anne-Marie Ochieng-Whitfield. Entries from the other record say so."))
			.toBeVisible();
	});

	it('names the signed-in Staff member You on her own entries, and everyone else by name (#3270)', async () => {
		atSection('activity');
		await setup();

		const log = testPage.getByRole('region', { name: 'Activity', exact: true });
		await expect.element(log.getByText('You', { exact: true }).first()).toBeVisible();
		await expect.element(log.getByText('Bethany Kroll').first()).toBeVisible();
		await expect.element(log.getByText('DoulaCloud').first()).toBeVisible();
		await expect.element(log.getByText('Anne-Marie Ochieng-Whitfield', { exact: true })).not.toBeInTheDocument();
	});

	it('opens an entry that counted answers to name every one, and no other entry opens (#3212)', async () => {
		atSection('activity');
		await setup();
		await expect.element(testPage.getByText('Care provider', { exact: true })).not.toBeVisible();

		await testPage.getByText('All 4 answers changed').click();

		await expect.element(testPage.getByText('Care provider', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Planned setting', { exact: true })).toBeVisible();
		expect(document.querySelectorAll('summary')).toHaveLength(1);
	});

	it('says a note was added, changed and removed, and by whom, never its words', async () => {
		atSection('activity');
		await setup();

		await expect.element(testPage.getByText('Note added')).toBeVisible();
		await expect.element(testPage.getByText('Note changed')).toBeVisible();
		await expect.element(testPage.getByText('Note removed')).toBeVisible();
		await expect.element(testPage.getByText('Bethany Kroll').first()).toBeVisible();
	});

	it('loads more from the cursor and hides the button on the last page', async () => {
		atSection('activity');
		await setup({ more: lastActivityPage });
		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText('Data erased on request')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/practices/${practiceId}/clients/${clientId}/activity?cursor=cursor-2`);
		await expect.element(testPage.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
	});

	it('keeps the entries and says so beside a refused Load more', async () => {
		atSection('activity');
		await setup({ moreStatus: 500 });
		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText('We could not load more Activity.')).toBeVisible();
		await expect.element(testPage.getByText('Record added')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
	});

	it('says the Activity could not be loaded, marks the line, and reads again', async () => {
		atSection('activity');
		await setup({ activityStatus: 500 });

		await expect.element(testPage.getByText('We could not load the Activity.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Activity, could not be read' })).toBeVisible();
		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
	});

	it('says nothing has happened when a read comes back empty', async () => {
		atSection('activity');
		await setup({ activity: { items: [], hasMore: false } });

		await expect.element(testPage.getByText('Nothing has happened yet.')).toBeVisible();
	});
});

describe('Held records', () => {
	it('shows an Owner what an Erasure held, and finishes it once the period has ended', async () => {
		atSection('held-records');
		await setup({
			isOwner: true,
			roles: ['owner'],
			overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z' },
			hold: { held: true, until: '2032-12-10', canFinish: true }
		});

		await expect.element(testPage.getByText(/kept until Dec 10, 2032/)).toBeVisible();
		await testPage.getByRole('button', { name: /^Finish deleting .*records$/ }).click();
		await testPage.getByRole('button', { name: 'Finish deleting', exact: true }).click();

		await expect.element(testPage.getByText(/kept until Dec 10, 2032/)).not.toBeInTheDocument();
	});

});

describe('Erase data', () => {
	beforeEach(() => atSection('erase-data'));

	it('names each unsettled Invoice with a link to its care and draws no button', async () => {
		await setup({
			isOwner: true,
			roles: ['owner'],
			eligibility: {
				unsettledInvoices: [
					{ invoiceId: 'invoice-1', engagementId: 'engagement-1', status: 'open', amountCents: 450_000, currency: 'usd', createdAt: '2026-08-01T00:00:00Z' }
				]
			}
		});

		await expect
			.element(testPage.getByRole('link', { name: '$4,500.00 Invoice from Jul 31, 2026' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-1#invoice-invoice-1`);
		await expect.element(testPage.getByRole('button', { name: /^Erase / })).not.toBeInTheDocument();
	});

	it('says a second factor is needed', async () => {
		await setup({ isOwner: true, roles: ['owner'], hasSecondFactor: false });

		await expect.element(testPage.getByText("You need two-factor authentication before you can erase Persephone's data.")).toBeVisible();
	});

	it('says the notes are deleted, in the section and the dialog', async () => {
		await setup({
			isOwner: true,
			roles: ['owner'],
			eligibility: { unsettledInvoices: [] }
		});

		await expect.element(testPage.getByText(/and deletes the notes on Persephone's record/)).toBeVisible();
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).click();
		const dialog = testPage.getByRole('dialog');
		await expect.element(dialog.getByText(/deletes every note on Persephone's record/)).toBeVisible();
	});

	it('erases after the dialog, and reads the record as erased', async () => {
		await setup({ isOwner: true, roles: ['owner'] });
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).click();
		apiFetchWithSession.mockImplementation((path: string) => {
			if (path.endsWith('/erasure')) return Promise.resolve(jsonResponse({ erasedAt: '2026-12-02T15:00:00Z' }));
			if (path.includes('/activity')) return Promise.resolve(jsonResponse(activityPage));
			return Promise.resolve(jsonResponse({ ...baseDetail, standing: 'erased', erasedAt: '2026-12-02T15:00:00Z' }));
		});
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).last().click();

		await expect.element(testPage.getByText('Erased Dec 2, 2026')).toBeVisible();
	});

	it('says why an erase was refused and keeps the dialog open', async () => {
		await setup({ isOwner: true, roles: ['owner'] });
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).click();
		apiFetchWithSession.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).last().click();

		await expect.element(testPage.getByText('We could not reach the service. Check your connection and try again.')).toBeVisible();
	});

	it('says a server refusal of the erase in words', async () => {
		await setup({ isOwner: true, roles: ['owner'] });
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).click();
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse('no', 409)));
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).last().click();

		await expect.element(testPage.getByText('We could not erase this data. Try again.')).toBeVisible();
	});

	it('says the check failed, marks the line and reads again', async () => {
		await setup({ isOwner: true, roles: ['owner'], eligibilityStatus: 500 });

		await expect.element(testPage.getByText("We could not check whether Persephone's data can be erased.")).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Erase data, could not be read' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
	});

	it('says the service could not be reached when the check never arrives, not the refused words', async () => {
		await setup({ isOwner: true, roles: ['owner'], eligibilityError: new TypeError('Failed to fetch') });

		await expect.element(testPage.getByText('We could not reach the service. Check your connection and try again.')).toBeVisible();
		await expect.element(testPage.getByText(/We could not check whether/)).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
	});
});

describe('states and outcomes', () => {
	it('shows a failed read with the back link, in words, and reads again', async () => {
		await setup({ detailStatus: 500 });

		await expect.element(testPage.getByText("We could not load this Client's record.")).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Clients' })).toBeVisible();
		apiFetchWithSession.mockImplementation((path: string) =>
			Promise.resolve(jsonResponse(path.includes('/activity') ? activityPage : baseDetail))
		);
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
	});

	it('says the service could not be reached when the request never arrives', async () => {
		await setup({ detailError: new TypeError('Failed to fetch') });

		await expect.element(testPage.getByText('We could not reach the service. Check your connection and try again.')).toBeVisible();
		await expect.element(testPage.getByText('Failed to fetch')).not.toBeInTheDocument();
	});

	it('draws the not-found page for a record that is not there', async () => {
		await setup({ detailStatus: 404 });

		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
	});

	it('follows a joined record to the survivor', async () => {
		await setup({ overrides: { mergedInto: 'client-2' } });

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients/client-2`));
	});

	it('says what the save that led here did, and takes focus', async () => {
		goto.mockImplementationOnce(async () => {
			await setup();
		});

		await gotoWithOutcome(fixture.url, 'Phone number saved.');

		const message = testPage.getByRole('status').filter({ hasText: 'Phone number saved.' });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
	});

	it.each([
		['phone', 'details'],
		['sections/0', 'practice-questions']
	])('draws the saved line in the section of the one Change that was saved, with its row: %s', async (slug, sectionId) => {
		atSection(sectionId);
		holdChangeFocus(slug);
		goto.mockImplementationOnce(async () => {
			await setup();
		});

		await gotoWithOutcome(fixture.url, 'Saved.');

		const message = testPage.getByRole('status').filter({ hasText: 'Saved.' });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
		expect(testPage.getByRole('status').filter({ hasText: 'Saved.' }).elements()).toHaveLength(1);
		const section = document.activeElement!.closest('section')!;
		expect(section.id).toBe(sectionId);
		const change = [...section.querySelectorAll<HTMLAnchorElement>('a[href*="step="]')].find(
			(link) => new URL(link.href).searchParams.get('step') === slug
		);
		expect(change).toBeDefined();
	});

	it.each(['name', 'date-of-birth', 'email', 'phone', 'address', 'sections/0', 'sections/1'])(
		'moves focus to the row Change the reader came back from: %s',
		async (slug) => {
			atSection(slug.startsWith('sections') ? 'practice-questions' : 'details');
			holdChangeFocus(slug);
			await setup();

			await vi.waitFor(() => {
				const href = (document.activeElement as HTMLAnchorElement | null)?.href;
				expect(href && new URL(href).searchParams.get('step')).toBe(slug);
			});
		}
	);
});
