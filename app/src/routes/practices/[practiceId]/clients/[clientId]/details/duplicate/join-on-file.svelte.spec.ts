import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { MergePreview } from '#lib/clientDetail.js';
import { jsonResponse } from '#lib/testResponse.js';
import { captureLanding } from '#lib/testOutcome.js';
import { practiceSession } from '../../../../../../routeFixture.js';
import { clientId, practiceId, seedDetails } from '../detailsFixture.js';
import JoinOnFile from './JoinOnFile.svelte';
import { apiFetchWithSession, goto, pageState } from '#testing/routePage.js';

/*
 * The join page Find a Client's `?for=` door opens (#2754): it lists what
 * joining would do from the BFF's plan before anything is done.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/routePage.js'));

const otherId = 'client-2';
const recordHref = `/practices/${practiceId}/clients/${clientId}`;

const preview: MergePreview = {
	keptClientId: clientId,
	joinedClientId: otherId,
	openRecordIsKept: true,
	facts: [],
	questions: [{ fieldId: 'pets', label: 'Pets at home', value: 'Dog', from: 'joined' }],
	moves: { engagements: 2, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 },
	waitingInviteRevoked: true
};

const other = {
	id: otherId,
	standing: 'live',
	givenName: 'Annie',
	familyName: 'Ochieng',
	preferredName: '',
	email: '',
	phone: '+15855550142',
	addressLine1: '',
	addressLine2: '',
	addressLocality: '',
	addressRegion: '',
	addressPostalCode: '',
	dateOfBirth: '',
	createdAt: '2025-01-05T15:00:00Z',
	fieldValues: {},
	resolvedFields: [{ fieldId: 'pets', label: 'Pets at home', type: 'text', value: 'Dog' }],
	engagements: [{ engagementId: 'e1', kind: 'birth', status: 'active', createdAt: '2025-01-06T15:00:00Z', doulas: [{ name: 'Rowan Petrosyan' }] }]
};

/**
Answers each read by its address, the way the BFF does.
*/
function answer({ previewResponse = jsonResponse(preview), mergeResponse = jsonResponse({ id: clientId }), otherBody = other }: { previewResponse?: Response; mergeResponse?: Response; otherBody?: unknown } = {}) {
	apiFetchWithSession.mockImplementation(async (url: string) => {
		if (url.includes('merge-preview')) return previewResponse;
		if (url.endsWith('/merge')) return mergeResponse;
		return jsonResponse(otherBody);
	});
}

async function setup(roles: string[] = ['owner']) {
	Object.assign(pageState, {
		params: { practiceId, clientId },
		url: new URL(`https://example.test${recordHref}/details/duplicate?match=${otherId}`),
		data: practiceSession(roles)
	});
	await render(JoinOnFile, { otherId });
}

function continueButton() {
	return testPage.getByRole('button', { name: /^(Continue|Join the two records|Keep both records)$/ });
}

async function submitJoin() {
	await expect.element(continueButton()).toBeVisible();
	await testPage.getByLabelText('Yes, join the two records into one').click();
	await continueButton().click();
}

beforeEach(() => {
	goto.mockReset();
	goto.mockResolvedValue(undefined);
	apiFetchWithSession.mockReset();
	seedDetails();
});

describe('a record that was joined to another since the match was found', () => {
	it('goes to the join with the survivor', async () => {
		answer({ otherBody: { id: otherId, standing: 'merged', mergedInto: 'client-3' } });
		await setup();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${recordHref}/details/duplicate?match=client-3`, { replace: true }));
	});

	it('goes to the open record when it is the survivor', async () => {
		answer({ otherBody: { id: otherId, standing: 'merged', mergedInto: clientId } });
		await setup();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(recordHref, { replace: true }));
	});
});

describe('the join page', () => {
	it('lists both records, the one kept, what moves and what is withdrawn before anything is done', async () => {
		answer();
		await setup();

		await expect.element(testPage.getByText('Anne-Marie Ochieng-Whitfield, Client since Sep 2024, no care yet')).toBeVisible();
		await expect.element(testPage.getByText('Annie Ochieng, Client since Jan 2025, birth care with Rowan Petrosyan')).toBeVisible();
		await expect.element(testPage.getByText('Record kept')).toBeVisible();
		await expect.element(testPage.getByText('Record closed')).toBeVisible();
		await expect.element(testPage.getByText('An invitation to sign in that has not been accepted is withdrawn', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Phone number')).toBeVisible();
		await expect.element(testPage.getByText('Not set → (585) 555-0142')).toBeVisible();
		await expect.element(testPage.getByText('Stays Anne-Marie. Annie on the other record is not kept.')).toBeVisible();
		await expect.element(testPage.getByText('Not set → Dog')).toBeVisible();
	});

	it('says what is not kept, and how to keep it, directly above the button', async () => {
		answer();
		await setup();
		const advice = testPage.getByText('To keep a value that is not kept, change that detail on the kept record first', { exact: false });

		await expect.element(advice).toBeVisible();
		const button = continueButton().element();
		expect(advice.element().compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('says nothing is dropped when the other record only fills blanks', async () => {
		apiFetchWithSession.mockImplementation(async (url: string) =>
			jsonResponse(url.includes('merge-preview') ? preview : { ...other, givenName: '', familyName: '' })
		);
		await setup();

		await expect.element(testPage.getByText('Not set → (585) 555-0142')).toBeVisible();
		await expect.element(testPage.getByText('To keep a value that is not kept', { exact: false })).not.toBeInTheDocument();
	});

	it('says the join could not be done, without connection words, when the BFF fails', async () => {
		answer({ mergeResponse: jsonResponse({ code: 'INTERNAL', message: 'internal error' }, 500) });
		await setup();
		await submitJoin();

		await expect.element(testPage.getByText('We could not join the two records. Try again.')).toBeVisible();
	});

	it('says to check the connection when the request never arrived', async () => {
		answer();
		await setup();
		await expect.element(continueButton()).toBeVisible();
		apiFetchWithSession.mockRejectedValue(new TypeError('Failed to fetch'));

		await testPage.getByLabelText('Yes, join the two records into one').click();
		await continueButton().click();

		await expect
			.element(testPage.getByText('We could not join the two records. Check your connection, then try again.'))
			.toBeVisible();
	});

	it('keeps the other record when it is kept, and says so', async () => {
		answer({ previewResponse: jsonResponse({ ...preview, openRecordIsKept: false, waitingInviteRevoked: false }) });
		await setup();

		await expect.element(testPage.getByText('Annie Ochieng, Client since Jan 2025, birth care with Rowan Petrosyan').first()).toBeVisible();
		await expect.element(testPage.getByText('An invitation to sign in that has not been accepted')).not.toBeInTheDocument();
	});

	it('asks for an answer before it does anything', async () => {
		answer();
		await setup();
		await expect.element(continueButton()).toBeVisible();

		await continueButton().click();

		await expect.element(testPage.getByText('Choose whether this is the same person').first()).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('joins the two records and says so on the record', async () => {
		answer();
		await setup();
		await expect.element(continueButton()).toBeVisible();

		await testPage.getByLabelText('Yes, join the two records into one').click();
		const landing = captureLanding(goto);
		await continueButton().click();

		await vi.waitFor(() => expect(landing).toEqual({ href: `${recordHref}#details`, message: 'The two records are joined.' }));
		const merge = apiFetchWithSession.mock.calls.find(([url]) => String(url).endsWith('/merge'))!;
		expect(sentJson(merge[1])).toMatchObject({ otherClientId: otherId });
	});

	it('keeps both records when they are different people, joining nothing', async () => {
		answer();
		await setup();
		await expect.element(continueButton()).toBeVisible();

		await testPage.getByLabelText('No, these are different people').click();
		const landing = captureLanding(goto);
		await continueButton().click();

		await vi.waitFor(() => expect(landing).toEqual({ href: `${recordHref}#details`, message: 'Both records are kept.' }));
		expect(apiFetchWithSession.mock.calls.some(([url]) => String(url).endsWith('/merge'))).toBe(false);
	});

	it('shows a refused join in words and stays', async () => {
		answer({ mergeResponse: jsonResponse({ code: 'FORBIDDEN', message: 'Nope, not today.' }, 403) });
		await setup();
		await submitJoin();

		await expect.element(testPage.getByText('There is a problem')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('offers no act to a reader the BFF would refuse, and says why', async () => {
		answer();
		await setup(['doula']);

		await expect
			.element(testPage.getByText('Only an Owner or an Admin can join two records', { exact: false }))
			.toBeVisible();
		await expect.element(continueButton()).not.toBeInTheDocument();
		await expect
			.element(testPage.getByRole('link', { name: 'Back to the Client\'s record' }))
			.toHaveAttribute('href', `${recordHref}#details`);
	});

	it('says it could not load, and tries again', async () => {
		answer({ previewResponse: jsonResponse({ code: 'INTERNAL', message: 'down' }, 500) });
		await setup();

		await expect.element(testPage.getByText('We could not load what joining would do.').first()).toBeVisible();
		answer();
		await testPage.getByRole('button', { name: 'Try again' }).click();

		await expect.element(testPage.getByText('Phone number')).toBeVisible();
	});

	it('names what comes across apart from the facts, and says none when no care comes', async () => {
		answer({
			previewResponse: jsonResponse({
				...preview,
				moves: { engagements: 1, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 2, telehealthConsents: 0, writtenRecommendations: 0 }
			})
		});
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Added from the other record' })).toBeVisible();
		await expect.element(testPage.getByText('1 piece of care, 2 notes')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: "Anne-Marie Ochieng-Whitfield's details after the join" })).toBeVisible();
		await expect
			.element(testPage.getByText("The kept record's details stay. The other record only fills in what the kept record leaves blank."))
			.toBeVisible();
		await expect
			.element(testPage.getByText('Each Activity entry stays labeled with the record it was written on', { exact: false }))
			.toBeVisible();
	});

	it('says none when nothing comes across', async () => {
		answer({
			previewResponse: jsonResponse({
				...preview,
				moves: { engagements: 0, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 }
			})
		});
		await setup();

		await expect.element(testPage.getByText('None', { exact: true })).toBeVisible();
	});

	it('names the kept record by the name it has after the join, so the rows cannot contradict it', async () => {
		apiFetchWithSession.mockImplementation(async (url: string) =>
			jsonResponse(url.includes('merge-preview') ? { ...preview, openRecordIsKept: false } : { ...other, givenName: 'Annie', familyName: '' })
		);
		await setup();

		await expect.element(testPage.getByText('Annie, Client since Jan 2025, birth care with Rowan Petrosyan')).toBeVisible();
		await expect.element(testPage.getByText('Not set → Ochieng-Whitfield')).toBeVisible();
	});

	it('names the act on the button before a choice is made, and follows the choice', async () => {
		answer();
		await setup();
		await expect.element(continueButton()).toHaveTextContent('Join the two records');

		await testPage.getByLabelText('No, these are different people').click();

		await expect.element(testPage.getByRole('button', { name: 'Keep both records' })).toBeVisible();

		await testPage.getByLabelText('Yes, join the two records into one').click();

		await expect.element(testPage.getByRole('button', { name: 'Join the two records' })).toBeVisible();
	});

	it('takes the warning off the screen once the two are said to be different people', async () => {
		answer();
		await setup();

		await testPage.getByLabelText('No, these are different people').click();

		await expect.element(testPage.getByText('This cannot be undone.', { exact: false })).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Each Activity entry stays labeled', { exact: false })).not.toBeInTheDocument();
	});

	it('says it cannot be undone beside the question, before an answer is chosen, to a reader who can join', async () => {
		answer();
		await setup();

		await expect.element(testPage.getByText('This cannot be undone.', { exact: false })).toBeVisible();
	});

	it('does not say it cannot be undone to a reader who cannot join', async () => {
		answer();
		await setup(['doula']);
		await expect.element(testPage.getByText('Only an Owner or an Admin', { exact: false })).toBeVisible();

		await expect.element(testPage.getByText('This cannot be undone.', { exact: false })).not.toBeInTheDocument();
	});

	it('puts focus on the question when the preview arrives after the page has drawn', async () => {
		let release!: () => void;
		const late = new Promise((done) => {
			release = () => done(jsonResponse(preview));
		});
		answer({ previewResponse: late as never });
		await setup();
		(document.activeElement as HTMLElement | null)?.blur();

		release();

		await expect.element(testPage.getByRole('heading', { level: 1 })).toHaveFocus();
	});
});
