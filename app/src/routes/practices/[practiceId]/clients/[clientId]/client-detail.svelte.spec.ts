import { forgetTypedForms } from '#lib/typedForms.js';
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { ClientDetail, RecordActivityPage } from '#lib/clientDetail.js';
import type { EraseEligibility } from '#lib/clientErasure.js';
import { gotoWithOutcome } from '#lib/outcome.js';
import { holdChangeFocus } from '#lib/changeFocus.js';
import Page from './+page.svelte';
import { installRecordPage } from './clientRecord.testing.js';
import { apiFetchWithSession, goto, pageState } from '#testing/routePage.js';
import { forgetHeldReads } from '#lib/heldReads.svelte.js';
import { activityPage, detail as baseDetail, lastActivityPage, momentsPage, notesPage } from './clientRecord.fixture.js';
import { erasedDetail, fixture, heldRecords, heldWords } from './page.fixture.js';
import { defined } from '#testing/defined.js';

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

const practiceId = defined(fixture.params.practiceId);
const clientId = defined(fixture.params.clientId);
const sessionOf = (roles: string[], extra: Record<string, unknown> = {}) => ({
	practiceId,
	staffId: 'staff-1',
	practiceName: 'Riverside Doula Collective',
	roles,
	isContractor: false,
	timezone: 'America/New_York',
	onCallChangesAt: '08:00',
	...extra
});

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	forgetTypedForms();
	pageState.url = new URL(fixture.url);
});

interface SetupOptions {
	overrides?: Partial<ClientDetail>;
	mergedInto?: string;
	roles?: string[];
	isOwner?: boolean;
	isContractor?: boolean;
	hasSecondFactor?: boolean;
	hasMultipleDoulas?: boolean;
	activity?: RecordActivityPage;
	moments?: unknown;
	momentsStatus?: number;
	activityStatus?: number;
	detailStatus?: number;
	detailError?: Error;
	eligibility?: EraseEligibility;
	hold?: unknown;
	holdStatus?: number;
	eligibilityStatus?: number;
	eligibilityError?: Error;
	more?: RecordActivityPage;
	moreStatus?: number;
	postStatus?: number;
	inviteResponse?: () => Response;
}

async function setup({
	overrides = {},
	mergedInto,
	roles = ['doula'],
	isOwner = false,
	isContractor = false,
	hasSecondFactor = true,
	hasMultipleDoulas,
	activity = activityPage,
	moments = momentsPage,
	momentsStatus = 200,
	activityStatus = 200,
	detailStatus = 200,
	detailError,
	eligibility = { unsettledInvoices: [], holdsClaim: false },
	hold = { held: false, awaitingPayment: false, canFinish: false },
	holdStatus = 200,
	eligibilityStatus = 200,
	eligibilityError,
	more ={ items: [], hasMore: false },
	moreStatus = 200,
	postStatus = 200,
	inviteResponse = () => jsonResponse({}, postStatus)
}: SetupOptions = {}) {
	await testPage.viewport(1440, 900);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (path === '/api/staff/session') return Promise.resolve(jsonResponse({ staffId: 'staff-1' }));
		if (path.endsWith('/portal-invite')) return Promise.resolve(inviteResponse());
		if (path.endsWith('/erasure-hold/finish')) return Promise.resolve(jsonResponse({ held: false }));
		if (path.endsWith('/erasure-hold')) return Promise.resolve(jsonResponse(hold, holdStatus));
		if (path.endsWith('/erasure')) {
			if (eligibilityError && init?.method !== 'POST') return Promise.reject(eligibilityError);
			return Promise.resolve(
				init?.method === 'POST'
					? jsonResponse({ erasedAt: '2026-12-02T15:00:00Z' })
					: jsonResponse(eligibility, eligibilityStatus)
			);
		}
		if (path.includes('/notes')) return Promise.resolve(jsonResponse(notesPage));
		if (path.endsWith('/moments')) return Promise.resolve(jsonResponse(moments, momentsStatus));
		if (path.includes('/activity?cursor=')) return Promise.resolve(jsonResponse(more, moreStatus));
		if (path.endsWith('/activity')) return Promise.resolve(jsonResponse(activity, activityStatus));
		if (path.includes('/engagement-requests/') || path.includes('/requests/')) return Promise.resolve(jsonResponse({}));
		if (detailError) return Promise.reject(detailError);
		return Promise.resolve(jsonResponse(mergedInto === undefined ? { ...baseDetail, ...overrides } : { id: baseDetail.id, standing: 'merged', mergedInto }, detailStatus));
	});
	pageState.data = { session: sessionOf(roles, hasMultipleDoulas === undefined ? {} : { hasMultipleDoulas }) };
	return render(Page, {
		data: { isContractor, isOwner, hasSecondFactor, session: sessionOf(roles, hasMultipleDoulas === undefined ? {} : { hasMultipleDoulas }) }
	});
}

function answerWith(path: string, answer: () => Promise<Response>) {
	const rest = apiFetchWithSession.getMockImplementation()!;
	apiFetchWithSession.mockImplementation((asked: string, init?: RequestInit) => (asked.endsWith(path) ? answer() : rest(asked, init)));
}

function atSection(id: string) {
	pageState.url = new URL(`${fixture.url}#${id}`);
}

const heading = (name: string) => testPage.getByRole('heading', { level: 1, name });
const card = (name: string) => testPage.getByRole('article', { name });
const openDetails = async (label = 'Edit Persephone\'s details') => {
	await testPage.getByRole('button', { name: label }).click();
	return testPage.getByRole('dialog', { name: 'Details' });
};

const neverInvited: Partial<ClientDetail> = {
	portalInviteStatus: undefined,
	portalInviteDelivery: undefined,
	portalInvite: undefined,
	emailSuppressed: false
};
const inviteDates = { sentAt: '2026-10-01T15:00:00Z', acceptedAt: '2026-10-03T15:00:00Z', expiresAt: '2026-10-08T15:00:00Z' };
const bouncedWords = 'Not delivered The email to this address bounced. Check the address, then send again.';

const signInStates: { name: string; overrides: Partial<ClientDetail>; reads: RegExp; does?: string[] }[] = [
	{ name: 'never invited', overrides: {}, reads: /^Not invited Send an invite$/, does: ['Send an invite'] },
	{ name: 'never invited, with no care', overrides: { engagements: [] }, reads: /^Not invited\. An invite is sent once work starts\.$/ },
	{ name: 'with no email address', overrides: { email: '' }, reads: /^Not invited\. Add an email address first\.$/ },
	{
		name: 'whose email address was removed after an invite',
		overrides: { email: '', portalInviteStatus: 'expired', portalInvite: inviteDates },
		reads: /^Invite expired Oct 8$/
	},
	{
		name: 'whose invite can still be accepted',
		overrides: { portalInviteStatus: 'invited', portalInviteDelivery: 'sent', portalInvite: inviteDates },
		reads: /^Invited Oct 1, not accepted yet Send again$/,
		does: ['Send again']
	},
	{
		name: 'whose invite bounced',
		overrides: { portalInviteStatus: 'invited', portalInviteDelivery: 'bounced' },
		reads: new RegExp(`^${bouncedWords} Change the email address Send again$`),
		does: ['Change the email address', 'Send again']
	},
	{
		name: 'whose invite was never sent',
		overrides: { portalInviteStatus: 'invited', portalInviteDelivery: 'dead_lettered' },
		reads: new RegExp(`^${bouncedWords} Change the email address Send again$`),
		does: ['Change the email address', 'Send again']
	},
	{
		name: 'whose invite expired',
		overrides: { portalInviteStatus: 'expired', portalInvite: inviteDates },
		reads: /^Invite expired Oct 8 Send again$/,
		does: ['Send again']
	},
	{ name: 'whose invite was withdrawn', overrides: { portalInviteStatus: 'revoked' }, reads: /^Invite withdrawn Send again$/, does: ['Send again'] },
	{
		name: 'who signs in through another record',
		overrides: { portalInviteStatus: 'refused' },
		reads: /^Invite refused: signs in through another record$/
	},
	{
		name: 'who signs in already',
		overrides: { portalInviteStatus: 'accepted', portalInvite: inviteDates },
		reads: /^Signed in to the portal Oct 3$/
	},
	{
		name: 'who signs in already at an address blocked since',
		overrides: { portalInviteStatus: 'accepted', portalInvite: inviteDates, emailSuppressed: true },
		reads: /^Signed in to the portal Oct 3$/
	},
	{
		name: 'erased before an invite was accepted',
		overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z', email: '', portalInviteStatus: 'revoked' },
		reads: /^Erased$/
	},
	{
		name: 'erased after signing in',
		overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z', email: '', portalInviteStatus: 'unlinked' },
		reads: /^Erased$/
	}
];

const blockedInvites: { name: string; overrides: Partial<ClientDetail> }[] = [
	{ name: 'never invited', overrides: {} },
	{ name: 'whose invite bounced', overrides: { portalInviteStatus: 'invited', portalInviteDelivery: 'bounced' } },
	{ name: 'whose invite can still be accepted', overrides: { portalInviteStatus: 'invited', portalInviteDelivery: 'complained' } },
	{ name: 'whose invite expired', overrides: { portalInviteStatus: 'expired' } },
	{ name: 'whose invite was withdrawn', overrides: { portalInviteStatus: 'revoked' } },
	{ name: 'who signs in through another record', overrides: { portalInviteStatus: 'refused' } }
];

const signInRow = () => {
	const row = testPage.getByText('Client sign-in', { exact: true }).element().closest('.row')!;
	return testPage.elementLocator(row).getByRole('definition');
};
const signInActs = () =>
	[...signInRow().getByRole('link').elements(), ...signInRow().getByRole('button').elements()].map((act) => act.textContent.trim());

describe('the record header', () => {
	it('names her by her preferred name in the heading and the sections alike, for a contractor too', async () => {
		await setup({ overrides: { preferredName: 'Mo' }, isContractor: true });

		await expect.element(heading('Mo Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'About Mo' })).toBeVisible();
		await openDetails("Edit Mo's details");
		await expect.element(testPage.getByRole('heading', { name: 'Who Mo is' })).toBeVisible();
		expect(document.title).toMatch(/^Mo Ochieng-Whitfield/);
	});

	it('opens with the person: her name, how to reach her, and Edit beside the name', async () => {
		await setup();

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Phone: (585) 555-0101' }))
			.toHaveAttribute('href', 'tel:+15855550101');
		await expect.element(testPage.getByRole('button', { name: "Edit Persephone's details" })).toBeVisible();
		await expect.element(testPage.getByText('Invite not delivered')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Start new work' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/${clientId}/engagement-requests/new`);
	});

	it('offers Details, not Edit, to a reader who cannot change them', async () => {
		await setup({ overrides: { can: { changeDetails: false, startWork: false, join: false } } });

		await expect.element(testPage.getByRole('button', { name: "Persephone's details" })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: "Edit Persephone's details" })).not.toBeInTheDocument();
	});

	it('draws no Start new work for a contractor, and no money', async () => {
		await setup({
			isContractor: true,
			overrides: { can: { changeDetails: true, startWork: false, join: false }, owed: undefined, engagements: baseDetail.engagements.map((piece) => ({ ...piece, owedCents: undefined, overdueCents: undefined })) }
		});

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).not.toBeInTheDocument();
		await expect.element(testPage.getByText(/owed|overdue/)).not.toBeInTheDocument();
	});

	it('names no Doula on a card on a Practice of one', async () => {
		await setup({ hasMultipleDoulas: false });

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		expect(document.querySelector('.care')!.textContent).not.toContain('Bethany Kroll');
	});

	it('names the Doulas on a card where the Practice has several', async () => {
		await setup({ hasMultipleDoulas: true });

		await expect.element(card('Birth').getByText(/Anne-Marie Ochieng-Whitfield and Bethany Kroll/)).toBeVisible();
		await expect.element(testPage.getByText('No Doula').first()).toBeVisible();
	});

	it('says Erased with the day for an erased record, and offers no moves', async () => {
		await setup({
			isOwner: true,
			roles: ['owner'],
			overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z' }
		});

		await expect.element(testPage.getByText('Erased Dec 2, 2026')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: /^Phone/ })).not.toBeInTheDocument();
	});
});

describe('the sections', () => {
	it('draws Care, About and Latest on the page with no box of links', async () => {
		await setup({ isOwner: true, roles: ['owner'] });

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Care' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'About Persephone' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 3, name: 'Notes' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 3, name: 'Practice questions' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Latest' })).toBeVisible();
		await expect.element(testPage.getByRole('complementary', { name: 'Facts' })).not.toBeInTheDocument();
	});

	it('puts Notes before Practice questions', async () => {
		await setup({ isContractor: true });
		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();

		const order = [...document.querySelectorAll('h3')].map((each) => each.textContent.trim());
		expect(order.indexOf('Notes')).toBeLessThan(order.indexOf('Practice questions'));
	});

	it('links each Consultation request the Client was added from', async () => {
		await setup({
			overrides: { consultationRequests: [{ requestId: 'request-1', receivedAt: '2026-11-03T15:00:00Z' }] }
		});

		await expect
			.element(testPage.getByRole('link', { name: 'Request received Nov 3, 2026' }))
			.toHaveAttribute('href', `/practices/${practiceId}/consultation-requests/request-1`);
	});

	it('draws no Consultation requests when the Client was added from none', async () => {
		await setup();

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Consultation requests' })).not.toBeInTheDocument();
	});

	it('keeps Erase data in the details drawer for an Owner, and away from a Doula', async () => {
		await setup();
		await openDetails();
		await expect.element(testPage.getByRole('heading', { name: 'Erase data' })).not.toBeInTheDocument();
		cleanup();

		await setup({ isOwner: true, roles: ['owner'] });
		await openDetails();
		await expect.element(testPage.getByRole('heading', { name: 'Erase data' })).toBeVisible();
	});

	it('says there is no care yet when there is none', async () => {
		await setup({ overrides: { engagements: [], owed: undefined, requests: { waiting: [], refused: [] } } });

		await expect.element(testPage.getByText('No care yet')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).toBeVisible();
	});

	it('opens the details drawer when it comes back to the details address', async () => {
		atSection('details');
		await setup();

		await expect.element(testPage.getByRole('dialog', { name: 'Details' })).toBeVisible();
	});

	it('marks the money red where an Invoice is overdue, and a Contract not sent orange', async () => {
		await setup();

		await expect.element(card('Birth').getByText('$400.00, 12 days overdue')).toBeVisible();
		await expect.element(card('Birth').getByText('Contract not sent')).toBeVisible();
	});
});

describe('Care', () => {
	it('opens each piece of care from its card, and puts care that ended in Past', async () => {
		await setup();

		await expect
			.element(card('Birth').getByRole('link', { name: 'Birth', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-1`);
		await expect
			.element(card('Postpartum').getByRole('link', { name: 'Messages, Postpartum' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-2#messages`);
		await expect.element(card('Birth').getByRole('link', { name: 'Birth Plan, Birth' })).toBeVisible();
		await expect.element(card('Postpartum').getByRole('link', { name: /^Birth Plan/ })).not.toBeInTheDocument();
		const past = testPage.getByRole('link', { name: /^Birth\s*Feb to Oct 2025/ });
		await expect.element(past).toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-3`);
	});

	it('words a loss and a Contract voided by erasure on the card', async () => {
		await setup({
			overrides: {
				engagements: [
					{
						...defined(baseDetail.engagements[0]),
						birthOutcome: 'loss',
						pregnancyEndedOn: '2026-12-09',
						contract: { state: 'voided', voidedByErasure: true }
					}
				]
			}
		});

		await expect.element(card('Birth').getByText('Pregnancy ended Dec 9')).toBeVisible();
		await expect.element(card('Birth').getByText('Contract voided by erasure')).toBeVisible();
		await expect.element(testPage.getByText(/weeks, due/)).not.toBeInTheDocument();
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
			.element(testPage.getByRole('link', { name: 'Email: persephone@example.test' }))
			.toHaveAttribute('href', 'mailto:persephone@example.test');
		await expect
			.element(testPage.getByRole('link', { name: /Open in Google Maps/ }))
			.toHaveAttribute('href', expect.stringContaining('https://www.google.com/maps/search/?api=1&query='));
		await expect
			.element(testPage.getByRole('dialog', { name: 'Details' }).getByRole('link', { name: 'Change' }).first())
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
		await expect.element(testPage.getByRole('dialog', { name: 'Details' }).getByRole('link', { name: 'Change' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: "Add Persephone's details" })).not.toBeInTheDocument();
	});

	it('draws no Find the other record when the read does not allow a join', async () => {
		atSection('details');
		await setup({ roles: ['owner'], isOwner: true, overrides: { can: { changeDetails: true, startWork: true, join: false } } });

		await expect.element(testPage.getByRole('dialog', { name: 'Details' }).getByRole('link', { name: 'Change' }).first()).toBeVisible();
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

	it('draws nothing to change when the read allows no change', async () => {
		atSection('details');
		await setup({ overrides: { can: { changeDetails: false, startWork: false, join: false } } });

		await expect.element(testPage.getByText('Not given').first()).toBeVisible();
		await expect.element(testPage.getByRole('dialog', { name: 'Details' }).getByRole('link', { name: 'Change' })).not.toBeInTheDocument();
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

	it.each(blockedInvites)('says a blocked address is blocked and offers no invite, for a Client $name', async ({ overrides }) => {
		atSection('details');
		await setup({ roles: ['owner'], isOwner: true, overrides: { ...neverInvited, ...overrides, emailSuppressed: true } });

		await expect.element(testPage.getByText('Client sign-in', { exact: true })).toBeVisible();
		await expect.element(signInRow()).toHaveTextContent(/^Email address blocked This address refused mail from DoulaCloud\. Blocked email addresses$/);
		expect(signInActs()).toEqual(['Blocked email addresses']);
	});

	it.each([
		['owner', true],
		['admin', true],
		['doula', false]
	])('shows Blocked email addresses only to a reader who may open it: %s', async (role, canOpen) => {
		atSection('details');
		await setup({ roles: [role], isOwner: role === 'owner' });

		await expect.element(testPage.getByText('This address refused mail from DoulaCloud.')).toBeVisible();
		const links = signInRow().getByRole('link').elements();
		expect(links.map((link) => link.getAttribute('href'))).toEqual(canOpen ? [`/practices/${practiceId}/settings/blocked-addresses`] : []);
		expect(signInRow().getByRole('button').elements()).toHaveLength(0);
	});

	it.each(signInStates)('reads the Client sign-in row of a Client $name, with what can be done', async ({ overrides, reads, does = [] }) => {
		atSection('details');
		await setup({ roles: ['owner'], isOwner: true, overrides: { ...neverInvited, ...overrides } });

		await expect.element(testPage.getByText('Client sign-in', { exact: true })).toBeVisible();
		await expect.element(signInRow()).toHaveTextContent(reads);
		expect(signInActs()).toEqual(does);
	});

	it.each(signInStates)('offers a reader who cannot change a Client $name nothing to do about sign-in', async ({ overrides }) => {
		atSection('details');
		await setup({
			overrides: { ...neverInvited, ...overrides, can: { changeDetails: false, startWork: false, join: false } }
		});

		await expect.element(testPage.getByText('Client sign-in', { exact: true })).toBeVisible();
		expect(signInActs()).toEqual([]);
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

	it('gives the link to share once an invite is sent', async () => {
		atSection('details');
		await setup({
			roles: ['owner'],
			isOwner: true,
			inviteResponse: () => jsonResponse({ inviteToken: 'a-fresh-token' }),
			overrides: { portalInviteStatus: 'expired', portalInviteDelivery: undefined, emailSuppressed: false }
		});
		await testPage.getByRole('button', { name: 'Send again' }).click();

		await expect.element(testPage.getByText(/a-fresh-token/)).toBeVisible();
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
		const drawn = [...document.querySelectorAll('dl .row')].filter((row) => labels.has(row.querySelector('dt')!.textContent.trim()));
		const filled = drawn.filter((row) => !/Add an? /.test(row.textContent));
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
	it('shows each answer under its question, the unanswered in one line, and one no longer asked', async () => {
		await setup();

		await expect.element(testPage.getByText('Not answered: Pronouns')).toBeVisible();
		await expect.element(testPage.getByText('Consents to photos at the birth')).toBeVisible();
		await expect.element(testPage.getByText('No longer asked')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Answer Practice questions' }))
			.toHaveAttribute('href', expect.stringContaining('step=sections%2F0'));
		await expect
			.element(testPage.getByRole('link', { name: 'Edit Birth history' }))
			.toHaveAttribute('href', expect.stringContaining('step=sections%2F1'));
	});

	it('offers no Edit to a reader who cannot change the answers', async () => {
		await setup({ overrides: { can: { changeDetails: false, startWork: false, join: false } } });

		await expect.element(testPage.getByText('Not answered: Pronouns')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Edit Birth history' })).not.toBeInTheDocument();
	});

	it('offers an Admin Add a question when there are none, and nobody else', async () => {
		await setup({ roles: ['admin'], overrides: { resolvedFields: [] } });
		await expect.element(testPage.getByText('No questions yet')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Add a question' }))
			.toHaveAttribute('href', `/practices/${practiceId}/settings/client-fields`);
	});

	it('offers a Doula no Add a question', async () => {
		await setup({ overrides: { resolvedFields: [] } });

		await expect.element(testPage.getByText('No questions yet')).toBeVisible();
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
		await setup({ overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z' } });

		await expect.element(testPage.getByText('Erased').first()).toBeVisible();
	});
});

describe('Latest (#3624)', () => {
	it('shows her latest three moments, each with its value, who and when, and a link to all of her activity', async () => {
		await setup();

		const latest = testPage.getByRole('region', { name: 'Latest' });
		await expect
			.element(latest.getByRole('link', { name: 'All activity' }))
			.toHaveAttribute('href', `/practices/${practiceId}/activity?client=${clientId}`);
		await expect.element(latest.getByText(/Feb 2(, 2027)?$/)).toBeVisible();
		await expect.element(latest.getByText(/Jan 29(, 2027)?$/)).toBeVisible();
		await expect.element(latest.getByText(/^\$2,000\.00, due Dec 14(, 2026)?$/)).toBeVisible();
		await expect
			.element(latest.getByRole('link', { name: 'Invoice sent' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-2#invoice-invoice-1`);
		await expect.element(latest.getByText('Invite refused')).toBeVisible();
		await expect.element(latest.getByRole('link', { name: 'Invite refused' })).not.toBeInTheDocument();
		await expect.element(latest.getByText(/^You, Nov 2(, 2026)?$/)).toBeVisible();
	});

	it('names the care each moment is about when she has more than one piece of care', async () => {
		await setup();

		const latest = testPage.getByRole('region', { name: 'Latest' });
		await expect.element(latest.getByText('Birth', { exact: true })).toBeVisible();
		await expect.element(latest.getByText('Postpartum', { exact: true })).toBeVisible();
	});

	it('names the Visit that started care (#3756)', async () => {
		await setup({
			moments: {
				...momentsPage,
				items: [
					{
						...momentsPage.items[0],
						action: 'care_phase_changed',
						opens: { kind: 'visit', engagementId: 'engagement-1', visitId: 'visit-1' },
						facts: {
							kind: 'change',
							values: { statusBefore: 'intake', statusAfter: 'active', causedBy: 'visit_logged', visitScheduledAt: '2031-03-07T17:00:00Z' }
						}
					}
				]
			}
		});

		const latest = testPage.getByRole('region', { name: 'Latest' });
		await expect.element(latest.getByText('Visit added Mar 7, 2031')).toBeVisible();
		await expect
			.element(latest.getByRole('link', { name: 'Care started' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-1#visit-visit-1`);
	});

	it('draws no Latest when nothing has happened, and says so when the moments cannot be read', async () => {
		await setup({ moments: { items: [], hasMore: false } });
		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Latest' })).not.toBeInTheDocument();
		cleanup();

		forgetHeldReads();
		await setup({ moments: 'no', momentsStatus: 500 });
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Latest' })).toBeVisible();
		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();
	});
});

describe('History, in the Details drawer', () => {
	it('says what changed, by whom, from which record, and the joined sentence', async () => {
		atSection('details');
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
		atSection('details');
		await setup();

		const log = testPage.getByRole('dialog', { name: 'Details' });
		await expect.element(log.getByText('You', { exact: true }).first()).toBeVisible();
		await expect.element(log.getByText('Bethany Kroll').first()).toBeVisible();
		await expect.element(log.getByText('DoulaCloud').first()).toBeVisible();
		await expect.element(log.getByText('Anne-Marie Ochieng-Whitfield', { exact: true })).not.toBeInTheDocument();
	});

	it('opens an entry that counted answers to name every one, and no other entry opens (#3212)', async () => {
		atSection('details');
		await setup();
		await expect.element(testPage.getByText('Care provider', { exact: true })).not.toBeVisible();

		await testPage.getByText('All 4 answers changed').click();

		await expect.element(testPage.getByText('Care provider', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Planned setting', { exact: true })).toBeVisible();
		expect(document.querySelectorAll('summary')).toHaveLength(1);
	});

	it('says a note was added, changed and removed, and by whom, never its words', async () => {
		atSection('details');
		await setup();

		await expect.element(testPage.getByText('Note added')).toBeVisible();
		await expect.element(testPage.getByText('Note changed')).toBeVisible();
		await expect.element(testPage.getByText('Note removed')).toBeVisible();
		await expect.element(testPage.getByText('Bethany Kroll').first()).toBeVisible();
	});

	it('loads more from the cursor and hides the button on the last page', async () => {
		atSection('details');
		await setup({ more: lastActivityPage });
		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText('Data erased on request')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/practices/${practiceId}/clients/${clientId}/activity?cursor=cursor-2`);
		await expect.element(testPage.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
	});

	it('keeps the entries and says so beside a refused Load more', async () => {
		atSection('details');
		await setup({ moreStatus: 500 });
		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText('We could not load more Activity.')).toBeVisible();
		await expect.element(testPage.getByText('Record added')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
	});

	it('says the Activity could not be loaded, and reads again', async () => {
		atSection('details');
		await setup({ activityStatus: 500 });

		await expect.element(testPage.getByText('We could not load the Activity.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
	});

	it('says nothing has happened when a read comes back empty', async () => {
		atSection('details');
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

		await expect.element(testPage.getByRole('definition').filter({ hasText: 'Dec 10, 2032' })).toBeVisible();
		await testPage.getByRole('button', { name: /^Finish deleting .*records$/ }).click();
		await testPage.getByRole('button', { name: 'Finish deleting', exact: true }).click();

		await expect.element(testPage.getByRole('definition').filter({ hasText: 'Dec 10, 2032' })).not.toBeInTheDocument();
	});

	const erasedOwner: SetupOptions = { isOwner: true, roles: ['owner'], overrides: { standing: 'erased', erasedAt: '2026-12-02T15:00:00Z' } };

	it('records that the Client was told', async () => {
		await setup({ ...erasedOwner, hold: heldRecords });
		answerWith('/erasure-hold/told', () =>
			Promise.resolve(jsonResponse({ ...heldRecords, toldAt: '2026-12-02T16:00:00Z', toldBy: 'Renata Alvarez' }))
		);

		await testPage.getByRole('button', { name: 'Record that the Client was told' }).click();

		await expect.element(testPage.getByRole('definition').filter({ hasText: 'Renata Alvarez' })).toBeVisible();
	});

	it.each([
		{ name: 'the refusal', answer: () => Promise.resolve(jsonResponse('Someone already recorded that this Client was told', 409)), says: 'Someone already recorded that this Client was told' },
		{ name: 'a lost connection', answer: () => Promise.reject(new TypeError('Failed to fetch')), says: 'We could not reach the service. Check your connection and try again.' }
	])('says $name when telling is not recorded', async ({ answer, says }) => {
		await setup({ ...erasedOwner, hold: heldRecords });
		answerWith('/erasure-hold/told', answer);

		await testPage.getByRole('button', { name: 'Record that the Client was told' }).click();

		await expect.element(testPage.getByText(says)).toBeVisible();
	});

	it('says the held records could not be read, and reads them again', async () => {
		await setup({ ...erasedOwner, hold: 'no', holdStatus: 500 });

		await expect.element(testPage.getByText(/We could not read the records kept for/)).toBeVisible();
		answerWith('/erasure-hold', () => Promise.resolve(jsonResponse(heldRecords)));
		await testPage.getByRole('button', { name: 'Try again' }).click();

		await expect.element(testPage.getByText(heldWords)).toBeVisible();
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
				],
				holdsClaim: false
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

	it('says which notes are deleted and which stay, in the section and the dialog', async () => {
		await setup({
			isOwner: true,
			roles: ['owner'],
			eligibility: { unsettledInvoices: [], holdsClaim: false }
		});

		await expect.element(testPage.getByText(/and Client page notes\. Contracts not yet signed are voided\./)).toBeVisible();
		await expect.element(testPage.getByText(/Visit notes and handoff notes stay in your Practice's record\./)).toBeVisible();
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).click();
		const dialog = testPage.getByRole('dialog', { name: "Erase Persephone's data" });
		await expect.element(dialog.getByText(/details, answers and Client page notes\. .* stay\. This cannot be undone\./)).toBeVisible();
	});

	it('fits the dialog and its buttons on a phone with every sentence showing', async () => {
		await testPage.viewport(320, 740);
		await setup({ isOwner: true, roles: ['owner'], eligibility: { unsettledInvoices: [], holdsClaim: true } });
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).click();
		const dialog = testPage.getByRole('dialog', { name: "Erase Persephone's data" });

		await expect.element(dialog.getByText(/What the Medicaid claim needs is kept for now\. This cannot be undone\./)).toBeVisible();
		const drawn = dialog.element();
		expect(drawn.scrollHeight).toBeLessThanOrEqual(drawn.clientHeight);
		expect(drawn.getBoundingClientRect().height).toBeLessThanOrEqual(740);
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

	it('puts the words to pass on in front of the Owner, with the email and phone the Erasure destroyed', async () => {
		await setup({ isOwner: true, roles: ['owner'], eligibility: { unsettledInvoices: [], holdsClaim: true } });
		await expect.element(testPage.getByText(/^Because a Medicaid claim was sent, its records are kept until the payer's retention period ends, with Persephone's name/)).toBeVisible();
		await expect.element(testPage.getByText(/The words to give Persephone about this come after you erase\./)).toBeVisible();
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).click();
		apiFetchWithSession.mockImplementation((path: string) => {
			if (path.endsWith('/erasure')) {
				return Promise.resolve(jsonResponse({ erasedAt: '2026-12-02T15:00:00Z', portalAccountQueued: false, held: { until: '2032-12-10', awaitingPayment: false, notice: heldWords } }));
			}
			if (path.includes('/activity')) return Promise.resolve(jsonResponse(activityPage));
			return Promise.resolve(jsonResponse(erasedDetail));
		});
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).last().click();

		await expect.element(testPage.getByRole('heading', { name: 'Words for Persephone' })).toHaveFocus();
		await expect.element(testPage.getByText(heldWords)).toBeVisible();
		const email = testPage.getByRole('link', { name: `Email: ${baseDetail.email}` });
		await expect.element(email).toHaveAttribute('href', expect.stringContaining(encodeURIComponent(heldWords)));
		await expect.element(testPage.getByRole('link', { name: 'Phone: (585) 555-0101' })).toBeVisible();
	});

	it.each([
		{ keeps: 'nothing', held: undefined, shows: "We could not load this Client's record." },
		{ keeps: 'claim records', held: { awaitingPayment: true, notice: heldWords }, shows: heldWords }
	])('never says an erase failed when only the read after it did, and it kept $keeps', async ({ held, shows }) => {
		await setup({ isOwner: true, roles: ['owner'] });
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).click();
		apiFetchWithSession.mockImplementation((path: string) =>
			Promise.resolve(path.endsWith('/erasure') ? jsonResponse({ erasedAt: '2026-12-02T15:00:00Z', portalAccountQueued: false, held }) : jsonResponse('no', 500))
		);
		await testPage.getByRole('button', { name: "Erase Persephone's data" }).last().click();

		await expect.element(testPage.getByText(shows)).toBeVisible();
		await expect.element(testPage.getByText('We could not erase this data. Try again.')).not.toBeInTheDocument();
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
	it('shows a failed read in words, and reads again', async () => {
		await setup({ detailStatus: 500 });

		await expect.element(testPage.getByText("We could not load this Client's record.")).toBeVisible();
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
		await setup({ mergedInto: 'client-2' });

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
		const section = document.activeElement!.closest(`#${sectionId}`)!;
		expect(section).not.toBeNull();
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

// #3603: a return to a Client's record draws what it held at once, and a refusal behind it clears it.
describe('the record opened again', () => {
	it('draws the record it last read in its first frame', async () => {
		await setup();
		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		cleanup();

		await setup({ detailStatus: 503 });

		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
	});

	it('draws the not-found page when the record is gone behind it', async () => {
		await setup();
		await expect.element(heading('Persephone Ochieng-Whitfield')).toBeVisible();
		cleanup();

		await setup({ detailStatus: 404 });

		await expect.element(heading('Persephone Ochieng-Whitfield')).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
	});
});
