import { typed } from '#lib/typedForms.js';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { CollisionMatch } from '#lib/client.js';
import { fullName } from '#lib/personName.js';
import { editMergeDraft } from '#lib/editMergeDraft.svelte.js';
import { detailsSavedMessage } from '#lib/intakeJourney.js';
import { captureLanding } from '#lib/testOutcome.js';
import { practiceSession, toPageState } from '../../../../../../routeFixture.js';
import Page from './+page.svelte';
import { clientId, fields, fixture, matches, practiceId, seedEditMergeDraft } from './page.fixture.js';
import { afterNavigate, beforeNavigate } from '$app/navigation';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession, goto, pageState } from '#testing/routePage.js';

/*
 * Gate two's question, on the details journey's save (#814, #2048). Modeled on
 * `intake-sequence.svelte.spec.ts`'s own "the duplicate check" block --
 * this route has no multi-step sequence around it, so it gets a spec of
 * its own rather than a shared one.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', async () => ({ ...(await import('#testing/routePage.js')), afterNavigate: vi.fn() }));

vi.mock('#lib/api.js', () => import('#testing/routePage.js'));

const firstMatch = defined(matches[0]);
const secondMatch = defined(matches[1]);
const base = `/practices/${practiceId}/clients/${clientId}/details/duplicate`;
const keptWords = 'Anne-Marie Ochieng-Whitfield';
const pending = '&pending=1';

function detailHref(id: string): string {
	return `/practices/${practiceId}/clients/${id}`;
}

function requestBody(callIndex: number): { override?: boolean; otherClientId?: string } {
	const init = defined(apiFetchWithSession.mock.calls[callIndex])[1] as RequestInit;
	return JSON.parse(init.body as string) as { override?: boolean; otherClientId?: string };
}

interface SetupOptions {
	/**
	 * A Change-link-style round trip, or a chosen match's own review state.
	 */
	search?: string;
	roles?: string[];
	respond?: Response;
}

async function setup({ search = '', respond, roles }: SetupOptions = {}) {
	const state = toPageState(fixture);
	Object.assign(pageState, { ...state, url: new URL(`${state.url.href}${search}`) }, roles ? { data: practiceSession(roles) } : {});
	if (respond) apiFetchWithSession.mockResolvedValue(respond);
	await render(Page);
}

beforeEach(() => {
	goto.mockReset();
	goto.mockResolvedValue(undefined);
	apiFetchWithSession.mockReset();
	seedEditMergeDraft();
});

describe('a direct load with nothing in the draft', () => {
	it('sends the reader back to her record', async () => {
		editMergeDraft.clear();

		await setup();

		expect(goto).toHaveBeenCalledWith(detailHref(clientId));
	});
});

describe('when gate two names a possible duplicate', () => {
	it('offers every match plus a different person, and says nothing has been saved yet', async () => {
		await setup();

		await expect
			.element(testPage.getByLabelText(fullName(firstMatch)).first())
			.toBeVisible();
		await expect.element(testPage.getByLabelText('No, a different person')).toBeVisible();
		await expect
			.element(testPage.getByText('Nothing has been saved yet', { exact: false }))
			.toBeVisible();
	});

	// #2143: the same line intake's question and Find a Client print.
	it('says under each match when it was added, when it was last cared for, and who its Doulas are', async () => {
		await setup();

		const radios = testPage.getByLabelText(fullName(firstMatch)).all();
		const busiest = defined(radios[0]);
		const empty = defined(radios[1]);
		await expect
			.element(busiest)
			.toHaveAccessibleDescription(/^Added Nov 14, 2023 · Birth, Postpartum · 1 piece of care under way · Doulas: Bethany Kroll, Priya Raman\s*The name you typed/);
		await expect.element(empty).toHaveAccessibleDescription(/^Added Oct 20, 2026 · No work started yet\s*The name you typed/);
	});

	// #2154: which record is kept, from `wouldSurvive`, under each match --
	// the fixture's first match survives, its second is absorbed, and both
	// carry the same full name, so only this line tells the two apart.
	it('says under each match which record choosing it keeps', async () => {
		await setup();

		const radios = testPage.getByLabelText(fullName(firstMatch)).all();
		const survives = defined(radios[0]);
		const absorbed = defined(radios[1]);
		await expect
			.element(survives)
			.toHaveAccessibleDescription(/Keeps this record\. The record you are changing is closed as a duplicate\.$/);
		await expect
			.element(absorbed)
			.toHaveAccessibleDescription(/Keeps the record you are changing\. This record is closed as a duplicate\.$/);
		await expect
			.element(testPage.getByText('whichever has more history', { exact: false }))
			.not.toBeInTheDocument();
	});

	it('refuses to go on until one of them is chosen', async () => {
		await setup();
		// #1705: no "Error: " title until the page is really refused.
		expect(document.title).toMatch(/^Is this the same person\?/);

		const nothingChosen = testPage.getByRole('button', { name: 'Continue', exact: true });
		await nothingChosen.click();

		await expect
			.element(testPage.getByRole('link', { name: 'Choose whether this is the same person' }))
			.toBeVisible();
		await expect.poll(() => document.title).toMatch(/^Error: Is this the same person\?/);
	});

	// #1710: the save leaves this page, so her record says it happened.
	it('re-sends the edit with override when a different person is chosen, and says the save happened', async () => {
		await setup({ respond: jsonResponse({ id: clientId, ...fields }) });

		await testPage.getByLabelText('No, a different person').click();
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Save without joining' }).click();

		expect(requestBody(0).override).toBe(true);
		await expect.poll(() => landing.href).toBe(detailHref(clientId));
		expect(landing.message).toBe(detailsSavedMessage(fields));
	});

	it('reviews the changes before writing them', async () => {
		await setup();

		await testPage.getByLabelText(fullName(firstMatch)).first().click();
		await testPage.getByRole('button', { name: 'Continue to the join' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}?match=${firstMatch.id}${pending}`);
	});

	it('names the match as the survivor and saves the merge on confirm (wouldSurvive: true)', async () => {
		await setup({
			search: `?match=${firstMatch.id}${pending}`,
			respond: jsonResponse({ id: firstMatch.id, ...fields })
		});

		await expect.element(testPage.getByRole('heading', { name: 'Join the two records into one?' })).toBeVisible();
		await expect
			.element(testPage.getByText(`${keptWords}, Client since Nov 2023, birth and postpartum care with Bethany Kroll and Priya Raman`))
			.toBeVisible();
		await expect.element(testPage.getByText(`${keptWords}, Client since Sep 2024, no care yet`)).toBeVisible();

		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Join the two records' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(
			`/api/practices/${practiceId}/clients/${clientId}/merge`,
			expect.objectContaining({ method: 'POST' })
		);
		expect(requestBody(0).otherClientId).toBe(firstMatch.id);
		// #1710: the record the merge kept says the save happened.
		await expect.poll(() => landing.href).toBe(detailHref(firstMatch.id));
		expect(landing.message).toBe(detailsSavedMessage(fields));
	});

	it('goes straight to the merge when nothing typed differs from the survivor', async () => {
		const noChangeMatch: CollisionMatch = { ...firstMatch, ...fields, id: 'client-5', wouldSurvive: true };
		editMergeDraft.open(clientId, fields, [noChangeMatch]);
		await setup({ respond: jsonResponse({ id: noChangeMatch.id, ...fields }) });

		await testPage.getByLabelText(fullName(noChangeMatch)).first().click();
		await testPage.getByRole('button', { name: 'Join the two records' }).click();

		expect(goto).toHaveBeenCalledWith(detailHref(noChangeMatch.id));
	});

	it('names the record being edited as the survivor when it is the older, unattached row (wouldSurvive: false)', async () => {
		const survivorFields = { ...fields, familyName: 'Okafor', phone: '' };
		const absorbed: CollisionMatch = {
			...secondMatch,
			id: 'client-6',
			familyName: 'Okafor-Reid',
			phone: '555-0199',
			wouldSurvive: false
		};
		editMergeDraft.open(clientId, survivorFields, [absorbed]);
		await setup({ search: `?match=${absorbed.id}${pending}`, respond: jsonResponse({ id: clientId, ...survivorFields }) });

		await expect.element(testPage.getByText(`${keptWords}, Client since Sep 2024, no care yet`)).toBeVisible();
		await expect.element(testPage.getByText('Anne-Marie Okafor-Reid, Client since Oct 2026, no care yet')).toBeVisible();
		await expect.element(testPage.getByText('Stays Okafor. Okafor-Reid on the other record is not kept.')).toBeVisible();
		await expect.element(testPage.getByText('Not set → 555-0199')).toBeVisible();
		await expect.element(testPage.getByText('To keep a value that is not kept', { exact: false })).toBeVisible();

		await testPage.getByRole('button', { name: 'Join the two records' }).click();

		expect(requestBody(0).otherClientId).toBe(absorbed.id);
		expect(goto).toHaveBeenCalledWith(detailHref(clientId));
	});

	it('surfaces a failed merge through the error summary', async () => {
		await setup({
			search: `?match=${firstMatch.id}${pending}`,
			respond: jsonResponse('this client record has already been merged into another', 409)
		});

		await testPage.getByRole('button', { name: 'Join the two records' }).click();

		await expect
			.element(testPage.getByText('this client record has already been merged into another'))
			.toBeVisible();
	});
});

describe('what the page says a merge actually does', () => {
	// #813 (ADR-0040) removed the page that said no merge was possible.
	// What replaced it is not silence: the word "merge" promises more than
	// the act delivers, so the screen has to say what it does not do
	// before she chooses it.
	it('offers a match even when the record being edited carries history', async () => {
		const attachedMatch: CollisionMatch = { ...firstMatch, wouldSurvive: false };
		editMergeDraft.open(clientId, fields, [attachedMatch]);
		await setup();

		await expect.element(testPage.getByLabelText(fullName(attachedMatch)).first()).toBeVisible();
		await expect
			.element(testPage.getByText("can't be combined with another record", { exact: false }))
			.not.toBeInTheDocument();
	});

	it('says each Activity entry keeps its own record, that spent Credits stay spent, and that it cannot be undone', async () => {
		await setup();

		await expect.element(testPage.getByText('Joining cannot be undone', { exact: false })).toBeVisible();
		await expect
			.element(testPage.getByText('Each Activity entry stays labeled with the record it was written on', { exact: false }))
			.toBeVisible();
		await expect.element(testPage.getByText('stay spent', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('histor', { exact: false })).not.toBeInTheDocument();
	});

	it('takes the join and its warning off the screen once a different person is chosen', async () => {
		await setup();
		await expect.element(testPage.getByText('Joining cannot be undone', { exact: false })).toBeVisible();

		await testPage.getByLabelText('No, a different person').click();

		await expect.element(testPage.getByText('Joining cannot be undone', { exact: false })).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Choosing an existing Client joins', { exact: false })).not.toBeInTheDocument();
	});

	it('says what each answer does with what was typed, and names the act on the button', async () => {
		await setup();
		await expect.element(testPage.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();

		await testPage.getByLabelText('No, a different person').click();

		await expect
			.element(testPage.getByLabelText('No, a different person'))
			.toHaveAccessibleDescription('Saves what you typed on this record, as its own record. Nothing is joined.');
		await expect.element(testPage.getByRole('button', { name: 'Save without joining' })).toBeVisible();

		await testPage.getByLabelText(fullName(firstMatch)).first().click();

		await expect.element(testPage.getByRole('button', { name: 'Continue to the join' })).toBeVisible();
	});

	it('still offers "No, a different person" as the other answer', async () => {
		await setup({ respond: jsonResponse({ id: clientId, ...fields }) });

		await testPage.getByLabelText('No, a different person').click();
		await testPage.getByRole('button', { name: 'Save without joining' }).click();

		expect(requestBody(0).override).toBe(true);
		expect(goto).toHaveBeenCalledWith(detailHref(clientId));
	});
});

describe('the confirm page reads like her record', () => {
	it('draws a stored phone number and a date of birth the way her record does, on both sides of the arrow', async () => {
		const stored: CollisionMatch = { ...firstMatch, phone: '+15855550199', dateOfBirth: '' };
		editMergeDraft.open(clientId, fields, [stored]);
		await setup({ search: `?match=${stored.id}${pending}` });

		await expect
			.element(testPage.getByText('Stays (585) 555-0199. You typed (585) 555-0142. It is not kept.'))
			.toBeVisible();
		await expect.element(testPage.getByText('Not set → Feb 9, 1988')).toBeVisible();
	});

	it('shows the whole result, headed by the name the kept record will have, with the dropped-value advice above the button', async () => {
		await setup({ search: `?match=${firstMatch.id}${pending}` });

		await expect
			.element(testPage.getByRole('heading', { level: 2, name: `${fullName(firstMatch)}'s details after the join` }))
			.toBeVisible();
		await expect.element(testPage.getByText('Stays Anne-Marie', { exact: true }).first()).toBeVisible();
		await expect
			.element(testPage.getByText('To keep a value that is not kept, change that detail on the kept record first', { exact: false }))
			.toBeVisible();
	});

	it('gives no dropped-value advice when nothing is dropped', async () => {
		const fills: CollisionMatch = { ...secondMatch, id: 'client-7', wouldSurvive: true };
		editMergeDraft.open(clientId, fields, [fills]);
		await setup({ search: `?match=${fills.id}${pending}` });

		await expect.element(testPage.getByText('Not set → (585) 555-0142')).toBeVisible();
		await expect.element(testPage.getByText('To keep a value that is not kept', { exact: false })).not.toBeInTheDocument();
	});

	it('says what else comes across to the kept record, and that it cannot be undone, beside the button', async () => {
		await setup({ search: `?match=${firstMatch.id}${pending}` });

		await expect
			.element(testPage.getByText('its pieces of care, with their Contracts, Invoices, Visits and Messages', { exact: false }))
			.toBeVisible();
		await expect.element(testPage.getByText('This cannot be undone.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Join the two records' })).toBeVisible();
	});
});

function answerJoin() {
	const preview = {
		keptClientId: clientId,
		joinedClientId: firstMatch.id,
		openRecordIsKept: true,
		facts: [],
		questions: [],
		moves: { engagements: 0, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 },
		waitingInviteRevoked: false
	};
	apiFetchWithSession.mockImplementation(async (url: string) =>
		jsonResponse(
			url.includes('merge-preview')
				? preview
				: { ...firstMatch, standing: 'live', engagements: firstMatch.engagements.map((engagement) => ({ ...engagement, doulas: [], newMessages: 0 })), resolvedFields: [] }
		)
	);
}

describe('the join entry from Find the other record', () => {
	it('never builds the join from a draft left in memory by an abandoned save', async () => {
		answerJoin();
		await setup({ search: `?match=${firstMatch.id}` });

		await expect.element(testPage.getByText('Is this the same person as', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Join the two records into one?')).not.toBeInTheDocument();
		await expect.element(testPage.getByText('(585) 555-0142')).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Not set → (585) 555-0199')).toBeVisible();
	});
});

describe('what matched', () => {
	it('says which typed fact the match already holds', async () => {
		const byPhone: CollisionMatch = { ...firstMatch, givenName: 'Alma', familyName: 'Sutherland', email: '', dateOfBirth: '', phone: '+15855550176' };
		editMergeDraft.open(clientId, { ...fields, phone: '585-555-0176' }, [byPhone]);
		await setup();

		await expect
			.element(testPage.getByLabelText('Alma Sutherland').first())
			.toHaveAccessibleDescription(/The phone number you typed, \(585\) 555-0176, is already on this record\./);
	});
});

describe('a refused save', () => {
	it('says the join could not be done and to try again when the BFF refuses with a 500', async () => {
		await setup({
			search: `?match=${firstMatch.id}${pending}`,
			respond: jsonResponse({ code: 'INTERNAL', message: 'internal error' }, 500)
		});

		await testPage.getByRole('button', { name: 'Join the two records' }).click();

		await expect.element(testPage.getByText('We could not join the two records. Try again.')).toBeVisible();
		await expect.element(testPage.getByText('connection', { exact: false })).not.toBeInTheDocument();
	});

	it('says to check the connection only when the request never arrived', async () => {
		await setup({ search: `?match=${firstMatch.id}${pending}` });
		apiFetchWithSession.mockRejectedValue(new TypeError('Failed to fetch'));

		await testPage.getByRole('button', { name: 'Join the two records' }).click();

		await expect.element(testPage.getByText(CONNECTION_PROBLEM)).toBeVisible();
	});

	it('says the save could not be done when a different person is refused with a 500', async () => {
		await setup({ respond: jsonResponse({ code: 'INTERNAL', message: 'internal error' }, 500) });

		await testPage.getByLabelText('No, a different person').click();
		await testPage.getByRole('button', { name: 'Save without joining' }).click();

		await expect.element(testPage.getByText('We could not save the changes. Try again.')).toBeVisible();
	});
});

describe('the result of joining, before a choice', () => {
	it('shows the result of the only match before anything is chosen, and names the act on the button', async () => {
		editMergeDraft.open(clientId, fields, [firstMatch]);
		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Continue to the join' })).toBeVisible();
		await expect
			.element(testPage.getByRole('heading', { level: 2, name: `${fullName(firstMatch)}'s details after the join` }))
			.toBeVisible();
		await expect.element(testPage.getByText('Record kept')).toBeVisible();
		await expect.element(testPage.getByText('Record closed')).toBeVisible();
	});

	it('shows the result of the chosen match when there are several, and none until one is chosen', async () => {
		await setup();
		await expect.element(testPage.getByText('Choose a record to see what joining would do.')).toBeVisible();
		await expect.element(testPage.getByText('Record kept')).not.toBeInTheDocument();

		await testPage.getByLabelText(fullName(firstMatch)).first().click();

		await expect.element(testPage.getByText('Record kept')).toBeVisible();
		await expect.element(testPage.getByText('Choose a record to see what joining would do.')).not.toBeInTheDocument();
	});

	it('shows no result for a different person, since nothing is joined', async () => {
		editMergeDraft.open(clientId, fields, [firstMatch]);
		await setup();

		await testPage.getByLabelText('No, a different person').click();

		await expect.element(testPage.getByText('Record kept')).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Choose a record to see what joining would do.')).not.toBeInTheDocument();
	});

	it('says Join the two records on the button before a choice when the only match changes nothing', async () => {
		const noChangeMatch: CollisionMatch = { ...firstMatch, ...fields, id: 'client-5', wouldSurvive: true };
		editMergeDraft.open(clientId, fields, [noChangeMatch]);
		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Join the two records' })).toBeVisible();
	});
});

function forgetModuleState() {
	editMergeDraft.matches = [];
	editMergeDraft.fields = { ...fields, givenName: '' };
}

describe('a reload of the page', () => {
	it('asks a Doula the same question again rather than sending her away', async () => {
		forgetModuleState();

		await setup({ roles: ['doula'] });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Is this the same person?' })).toBeVisible();
		await expect.element(testPage.getByLabelText('No, a different person')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('shows the join being reviewed again, with what was typed', async () => {
		forgetModuleState();

		await setup({ search: `?match=${firstMatch.id}${pending}` });

		await expect.element(testPage.getByRole('heading', { name: 'Join the two records into one?' })).toBeVisible();
		await expect.element(testPage.getByText('You typed (585) 555-0142. It is not kept.', { exact: false })).toBeVisible();
	});

	it('reads nothing back once the draft is cleared', async () => {
		editMergeDraft.clear();
		forgetModuleState();

		await setup({ roles: ['doula'] });

		await expect.poll(() => goto.mock.calls.length).toBe(1);
	});
});

describe('a draft left unanswered', () => {
	interface Leaving {
		willUnload: boolean;
		from: { route: { id: string } };
		to?: { route: { id: string } };
	}
	const here = '/practices/[practiceId]/clients/[clientId]/details/duplicate';

	async function setupLeaving() {
		await setup();
		const left = vi.mocked(beforeNavigate).mock.calls.at(-1)![0] as (navigation: Leaving) => void;
		return (leaving: Partial<Leaving>) =>
			left({ willUnload: false, from: { route: { id: here } }, to: { route: { id: '/practices/[practiceId]/clients/[clientId]/details/[step]' } }, ...leaving });
	}

	it('is gone from this tab once the reader goes Back, so a later visit does not open on the old collision', async () => {
		const leave = await setupLeaving();
		leave({});

		expect(editMergeDraft.matches).toEqual([]);
		expect(typed(`edit-merge:${clientId}`)).toBeUndefined();

		await setup();
		await expect.poll(() => goto.mock.calls.length).toBe(1);
		await expect.element(testPage.getByLabelText('No, a different person')).not.toBeInTheDocument();
	});

	it('is kept for a reload, and while the reader moves between this page\'s own questions', async () => {
		const leave = await setupLeaving();
		leave({ willUnload: true, to: undefined });
		leave({ to: { route: { id: here } } });

		expect(editMergeDraft.matches).toEqual(matches);
	});
});

describe('a reader sent back to the record', () => {
	it('is told nothing was waiting to be joined', async () => {
		editMergeDraft.clear();

		await setup();

		await expect.poll(() => goto.mock.calls.length).toBe(1);
		expect(goto).toHaveBeenCalledWith(detailHref(clientId));
	});

	it('says why to a reader who is neither Owner nor Admin, in the words the record shows', async () => {
		editMergeDraft.clear();
		const landing = captureLanding(goto);

		await setup({ roles: ['doula'] });

		await expect.poll(() => landing.href).toBe(detailHref(clientId));
		expect(landing.message).toBe('Only an Owner or an Admin can join two records. Ask one of them.');
	});

	it('says nothing was waiting to a reader who can join', async () => {
		editMergeDraft.clear();
		const landing = captureLanding(goto);

		await setup();

		await expect.poll(() => landing.href).toBe(detailHref(clientId));
		expect(landing.message).toBe('Nothing was waiting to be joined. To join two records, choose Find the other record.');
	});
});

describe('focus on arrival', () => {
	it('puts focus on the question as the page arrives', async () => {
		await setup();
		const arrived = vi.mocked(afterNavigate).mock.calls.at(-1)![0] as () => Promise<void>;

		await arrived();

		await expect.element(testPage.getByRole('heading', { level: 1 })).toHaveFocus();
	});
});
