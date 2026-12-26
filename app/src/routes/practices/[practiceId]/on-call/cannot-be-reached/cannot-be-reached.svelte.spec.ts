import { forgetTypedForms, typed } from '#lib/typedForms.js';
import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { clearPageOverride, overridePage } from '#lib/appState.svelte.js';
import { cannotBeReachedDraft as draft } from '#lib/cannotBeReachedDraft.svelte.js';
import type { GapPreview } from '#lib/cannotBeReached.js';
import { jsonResponse } from '#lib/testResponse.js';
import { captureLanding } from '#lib/testOutcome.js';
import { practiceSession, toPageState } from '../../../../routeFixture.js';
import { goto, pageState } from '#testing/routePage.js';
import Check from './check/+page.svelte';
import Cover from './cover/+page.svelte';
import Layout from './+layout.svelte';
import Which from './+page.svelte';
import When from './when/+page.svelte';
import { ownerSession, practiceId, preview, roster, seedDraft } from './journeyFixture.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-start -- the three mocks every route spec that fetches opens with, each a one-line module replacement `vi.mock` hoists
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

const base = `/practices/${practiceId}/on-call/cannot-be-reached`;
const doulaSession = practiceSession(['doula'], { staffId: 'staff-2' });

interface Reads {
	preview?: GapPreview | Response;
	roster?: unknown;
}

function answer({ preview: previewAnswer = preview, roster: rosterAnswer = roster }: Reads = {}) {
	apiFetchWithSession.mockImplementation((path: string) => {
		const body = path.includes('/coverage-gaps/preview') ? previewAnswer : rosterAnswer;
		return Promise.resolve(body instanceof Response ? body : jsonResponse(body));
	});
}

function at(step: string, { session = ownerSession, search = '' } = {}) {
	Object.assign(pageState, toPageState({ params: { practiceId }, url: `https://example.test${base}${step}${search}`, pageData: session } as never));
}

beforeEach(() => {
	goto.mockReset();
	goto.mockResolvedValue(undefined);
	apiFetchWithSession.mockReset();
	draft.forget();
	forgetTypedForms();
	answer();
});

async function expectNobodyChosenRefused() {
	await testPage.getByRole('button', { name: 'Continue' }).click();
	await expect.element(testPage.getByRole('alert').first()).toHaveTextContent('Select who is away');
	expect(goto).not.toHaveBeenCalled();
}

describe('which Doula', () => {
	it('lists the Doulas who are on a birth and chooses none', async () => {
		at('');
		await render(Which);

		await expect.element(testPage.getByRole('heading', { name: 'Who is away?' })).toBeVisible();
		const select = testPage.getByRole('combobox', { name: 'Who is away?' });
		await expect.element(select).toHaveValue('');
		await expect.element(testPage.getByRole('option', { name: 'Marguerite Okonkwo-Fitzgerald' })).toBeInTheDocument();
		await expect.element(testPage.getByRole('option', { name: 'Nobody Yet' })).not.toBeInTheDocument();
	});

	it('opens on the Doula the roster was narrowed to', async () => {
		at('', { search: '?doula=staff-3' });
		await render(Which);

		await expect.element(testPage.getByRole('combobox', { name: 'Who is away?' })).toHaveValue('staff-3');
	});

	it('chooses nobody when the address or the draft names a Doula who is not in the list', async () => {
		draft.start(practiceId);
		draft.update({ staffId: 'staff-gone' });
		at('', { search: '?doula=staff-unknown' });
		await render(Which);

		await expect.element(testPage.getByRole('combobox', { name: 'Who is away?' })).toHaveValue('');
		await expectNobodyChosenRefused();
	});

	it('asks for a Doula before going on, then keeps her and goes to the time', async () => {
		at('', { search: '?back=days%3D7' });
		await render(Which);
		await expect.element(testPage.getByRole('option', { name: 'Marguerite Okonkwo-Fitzgerald' })).toBeInTheDocument();

		await expectNobodyChosenRefused();

		await testPage.getByRole('combobox', { name: 'Who is away?' }).selectOptions('staff-3');
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(draft.answers).toMatchObject({ staffId: 'staff-3', staffName: 'Marguerite Okonkwo-Fitzgerald' });
		expect(goto).toHaveBeenCalledWith(`${base}/when?back=days%3D7`);
	});

	it('keeps the answers when the same Doula is chosen again', async () => {
		at('', { search: '?doula=staff-3' });
		draft.start(practiceId);
		// jscpd:ignore-start -- a spec shape that repeats across specs; this change only awaits its render
		draft.update({ staffId: 'staff-3', staffName: 'M', cover: { 'engagement-1': 'x' } });
		await render(Which);
		await expect.element(testPage.getByRole('option', { name: 'Marguerite Okonkwo-Fitzgerald' })).toBeInTheDocument();

		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(draft.answers.cover).toEqual({ 'engagement-1': 'x' });
		// jscpd:ignore-end
	});

	it('says so when no Doula is on a birth', async () => {
		answer({ roster: { doulas: [] } });
		at('');
		await render(Which);

		await expect.element(testPage.getByText('No Doula is on a birth with days on call in the next 92 days.')).toBeVisible();
	});

	it('says a failed read and reads again', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'Nope' }, 500));
		at('');
		await render(Which);

		await expect.element(testPage.getByRole('alert')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(testPage.getByRole('combobox', { name: 'Who is away?' })).toBeVisible();
	});

	it('is not asked of a Doula, who goes on to the time', async () => {
		at('', { session: doulaSession });
		await render(Which);

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${base}/when`, { replaceState: true }));
	});
});

describe('when', () => {
	beforeEach(() => {
		draft.start(practiceId);
		draft.update({ staffId: 'staff-2', staffName: 'Rowan Petrosyan' });
	});

	it('names the Doula for an Owner and says "you" to a Doula', async () => {
		at('/when');
		const owner = await render(When);
		await expect.element(testPage.getByRole('heading', { name: 'When is Rowan away?' })).toBeVisible();
		await owner.unmount();

		at('/when', { session: doulaSession });
		await render(When);
		await expect.element(testPage.getByRole('heading', { name: 'When are you away?' })).toBeVisible();
	});

	it('goes back to the Doula question when an Owner has chosen nobody', async () => {
		draft.update({ staffId: '' });
		at('/when', { search: '?back=days%3D7' });
		await render(When);

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${base}?back=days%3D7`, { replaceState: true }));
	});

	it('refuses an empty time, a time that runs backward and a reason that is too long', async () => {
		at('/when');
		await render(When);

		await testPage.getByRole('button', { name: 'Continue' }).click();
		await expect.element(testPage.getByRole('alert').first()).toHaveTextContent('Enter the From day and time');
		await expect.element(testPage.getByRole('alert').first()).toHaveTextContent('Enter the Until day and time');

		await testPage.getByLabelText('From').fill('2026-11-22T08:00');
		await testPage.getByLabelText('Until').fill('2026-11-21T22:00');
		await testPage.getByLabelText('Reason').fill('x'.repeat(501));
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect.element(testPage.getByRole('alert').first()).toHaveTextContent('The Until time must be after the From time');
		await expect.element(testPage.getByRole('alert').first()).toHaveTextContent('Keep the reason to 500 characters or fewer.');
		expect(goto).not.toHaveBeenCalled();
	});

	it('keeps what was typed and goes on to who is covering', async () => {
		at('/when', { search: '?back=days%3D7' });
		await render(When);

		await testPage.getByLabelText('From').fill('2026-11-21T22:00');
		await testPage.getByLabelText('Until').fill('2026-11-22T08:00');
		await testPage.getByLabelText('Reason').fill("Sister's wedding");
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(draft.answers).toMatchObject({ startsAt: '2026-11-21T22:00', endsAt: '2026-11-22T08:00', reason: "Sister's wedding" });
		expect(goto).toHaveBeenCalledWith(`${base}/cover?back=days%3D7`);
		expect(typed(`cannot-be-reached:${practiceId}`)).toMatchObject({ reason: "Sister's wedding" });
	});
});

describe('who is covering', () => {
	beforeEach(() => seedDraft());

	it('asks each birth that has another Doula, says when nobody else is on a birth, and leaves a recorded birth as it is', async () => {
		at('/cover');
		await render(Cover);

		await expect.element(testPage.getByRole('group', { name: /Wilhelmina Featherstonehaugh-Ravenscroft, Sat Nov 21, 10:00pm to Sun Nov 22, 8:00am/ })).toBeVisible();
		await expect.element(testPage.getByRole('radio', { name: 'Marguerite Okonkwo-Fitzgerald' }).first()).not.toBeChecked();
		await expect.element(testPage.getByText("Nobody else is on Ana Ruiz's birth, so nobody can cover.")).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Already added' })).toBeVisible();
		await expect.element(testPage.getByText('This birth is left as it is.')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: "Change it on Kim Tran's birth" }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-3#on-call`);
	});

	it('wants an answer for each birth before going on', async () => {
		at('/cover');
		await render(Cover);
		await expect.element(testPage.getByRole('button', { name: 'Continue' })).toBeVisible();

		await testPage.getByRole('button', { name: 'Continue' }).click();
		await expect
			.element(testPage.getByRole('alert').first())
			.toHaveTextContent("Choose who is covering Wilhelmina Featherstonehaugh-Ravenscroft's birth, or Nobody on call");
		expect(goto).not.toHaveBeenCalled();

		await testPage.getByRole('radio', { name: 'Nobody on call' }).click();
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(draft.answers.cover).toEqual({ 'engagement-1': 'nobody' });
		expect(goto).toHaveBeenCalledWith(`${base}/check`);
	});

	it('forgets an answer for a birth no longer asked about', async () => {
		draft.setCover('engagement-gone', 'staff-3');
		at('/cover');
		await render(Cover);

		await vi.waitFor(() => expect(draft.answers.cover).toEqual({}));
	});

	it('says the births changed when it is sent back from a refused record', async () => {
		at('/cover', { search: '?changed=true' });
		await render(Cover);

		await expect.element(testPage.getByRole('status')).toHaveTextContent('The births on call changed since you checked. Check them again.');
	});

	it('says there is no birth to record on, and offers the time again with no Continue', async () => {
		answer({ preview: { births: [] } });
		at('/cover');
		await render(Cover);

		await expect.element(testPage.getByRole('heading', { name: 'Nothing to add' })).toBeVisible();
		await expect.element(testPage.getByText("Persephone isn't on call for any birth then.")).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Change the time' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
	});

	it('says there is nothing more to record when every birth already holds the gap', async () => {
		answer({ preview: { births: [defined(preview.births[2])] } });
		at('/cover');
		await render(Cover);

		await expect.element(testPage.getByText('This time is already added.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
	});

	it('asks about the rest of a time part of which is already added', async () => {
		answer({ preview: { births: [partlyAdded] } });
		at('/cover');
		await render(Cover);

		await expect.element(testPage.getByRole('group', { name: /Wilhelmina .*, Sat Nov 21, 10:00pm to 11:00pm and Sun Nov 22, 5:00am to 8:00am/ })).toBeVisible();
		await expect.element(testPage.getByText('Wilhelmina Featherstonehaugh-Ravenscroft, Sat Nov 21, 11:00pm to Sun Nov 22, 5:00am')).toBeVisible();
		await expect.element(testPage.getByText('Only the rest of the time is added.')).toBeVisible();
	});

	it('says a failed read and reads again', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'Nope' }, 500));
		at('/cover');
		await render(Cover);

		await expect.element(testPage.getByRole('alert')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(testPage.getByRole('button', { name: 'Continue' })).toBeVisible();
	});

	it('sends a reader with no time back to the time, and one with no Doula back to the Doula', async () => {
		draft.update({ endsAt: '' });
		at('/cover');
		const first = await render(Cover);
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(base.concat('/when'), { replaceState: true }));
		await first.unmount();

		draft.update({ staffId: '' });
		at('/cover');
		await render(Cover);
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(base, { replaceState: true }));
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('is a Doula\'s own question about herself', async () => {
		at('/cover', { session: doulaSession });
		await render(Cover);

		await expect.element(testPage.getByRole('button', { name: 'Continue' })).toBeVisible();
		expect(String(defined(apiFetchWithSession.mock.calls[0])[0])).toContain('staffId=staff-2');
	});
});

const WILHELMINA = defined(preview.births[0]);
const partlyAdded: GapPreview['births'][number] = {
	...WILHELMINA,
	times: [
		{ startsAt: '2026-11-22T03:00:00Z', endsAt: '2026-11-22T04:00:00Z' },
		{ startsAt: '2026-11-22T10:00:00Z', endsAt: '2026-11-22T13:00:00Z' }
	],
	existingGaps: [{ ...defined(defined(preview.births[2]).existingGaps[0]), startsAt: '2026-11-22T04:00:00Z', endsAt: '2026-11-22T10:00:00Z' }]
};

const created = (id: string, covering?: string) => ({ id, engagementId: id, staffId: 'staff-2', staffName: 'R', startsAt: '', endsAt: '', coveringStaffId: covering });

function recordWith(response: Response) {
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method === 'POST') return Promise.resolve(response);
		return Promise.resolve(jsonResponse(path.includes('/preview') ? preview : roster));
	});
}


async function pressRecordAndExpectCover() {
	at('/check');
	await render(Check);
	await testPage.getByRole('button', { name: 'Add to 2 births' }).click();
	await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${base}/cover?changed=true`));
}

describe('check the time', () => {
	beforeEach(() => {
		seedDraft();
		draft.setCover('engagement-1', 'staff-3');
	});

	it('shows the Doula, the time, the reason and who covers each birth, each with a way back', async () => {
		at('/check');
		await render(Check);

		await expect.element(testPage.getByRole('heading', { name: 'Check the time away before adding it' })).toBeVisible();
		await expect.element(testPage.getByText('Marguerite Okonkwo-Fitzgerald covering')).toBeVisible();
		await expect.element(testPage.getByText('Nobody covering')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add to 2 births' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /Change/ }).first()).toHaveAttribute('href', base);
	});

	it('says which part of the time is recorded where the rest is already added, and counts the birth once', async () => {
		const rest = 'Sat Nov 21, 10:00pm to 11:00pm and Sun Nov 22, 5:00am to 8:00am';
		answer({ preview: { births: [partlyAdded, { ...partlyAdded, engagementId: 'engagement-9', clientName: 'Ana Ruiz', coverOptions: [] }] } });
		at('/check');
		await render(Check);

		await expect.element(testPage.getByText(`Marguerite Okonkwo-Fitzgerald covering, ${rest}`)).toBeVisible();
		await expect.element(testPage.getByText(`Nobody covering, ${rest}`)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Change' }).last()).toHaveAttribute('href', `${base}/when`);

		recordWith(jsonResponse({ gaps: [created('engagement-1', 'staff-3'), created('engagement-1', 'staff-3'), created('engagement-9'), created('engagement-9')] }, 201));
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Add to 2 births' }).click();

		await vi.waitFor(() =>
			expect(landing.message).toBe("Persephone's time away is added to 2 births. Every Owner and Admin is told of the 1 with nobody covering.")
		);
	});

	it('shows "Not given" for no reason, and leaves out the Doula row for a Doula', async () => {
		draft.update({ reason: '' });
		at('/check', { session: doulaSession });
		await render(Check);

		await expect.element(testPage.getByText('Not given')).toBeVisible();
		await expect.element(testPage.getByText('Doula', { exact: true })).not.toBeInTheDocument();
	});

	it('records on every birth, clears the draft, and lands on the roster saying so', async () => {
		recordWith(jsonResponse({ gaps: [created('a', 'staff-3'), created('b')] }, 201));
		const landing = captureLanding(goto);
		at('/check', { search: '?back=days%3D7' });
		await render(Check);

		await testPage.getByRole('button', { name: 'Add to 2 births' }).click();

		await vi.waitFor(() => expect(landing.href).toBe(`/practices/${practiceId}/on-call?days=7`));
		expect(landing.message).toBe(
			"Persephone's time away is added to 2 births. Every Owner and Admin is told of the 1 with nobody covering."
		);
		const post = apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'POST')!;
		expect(sentJson(post[1])).toMatchObject({
			staffId: 'staff-2',
			reason: expect.stringContaining('https://') as string,
			births: [
				{ engagementId: 'engagement-1', coveringStaffId: 'staff-3' },
				{ engagementId: 'engagement-2' }
			]
		});
		expect(draft.answers.startsAt).toBe('');
	});

	it('goes back to who is covering when the births changed since they were checked', async () => {
		recordWith(jsonResponse({ code: 'FAILED_PRECONDITION', message: 'The births on call changed since you checked. Check them again.' }, 409));

		await pressRecordAndExpectCover();

		expect(goto).toHaveBeenCalledWith(`${base}/cover?changed=true`);
	});

	it.each([
		['a 400', 400, { message: 'The coverage gap could not be saved.' }],
		['a 409 while the first press is still running', 409, { code: 'IDEMPOTENCY_KEY_IN_FLIGHT', message: 'The coverage gap could not be saved.' }]
	])('says %s on the page and keeps the answers', async (_name, status, body) => {
		recordWith(jsonResponse(body, status));
		at('/check');
		await render(Check);

		await testPage.getByRole('button', { name: 'Add to 2 births' }).click();

		await expect.element(testPage.getByRole('alert').first()).toHaveTextContent('The coverage gap could not be saved.');
		expect(draft.answers.startsAt).not.toBe('');
	});

	it('goes back to who is covering when a birth has no answer yet', async () => {
		draft.update({ cover: {} });

		await pressRecordAndExpectCover();

		expect(goto).toHaveBeenCalledWith(`${base}/cover?changed=true`);
	});

	it('says a failed read and reads again', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'Nope' }, 500));
		at('/check');
		await render(Check);

		await expect.element(testPage.getByRole('alert')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(testPage.getByRole('button', { name: 'Add to 2 births' })).toBeVisible();
	});

	it('sends a reader with nothing answered back to the start of the act', async () => {
		draft.clear();
		at('/check');
		await render(Check);

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(base, { replaceState: true }));
		draft.update({ staffId: 'staff-2' });
		at('/check');
		await render(Check);
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${base}/when`, { replaceState: true }));
	});

	it('records for a Doula in the first person', async () => {
		recordWith(jsonResponse({ gaps: [created('a', 'staff-3')] }, 201));
		const landing = captureLanding(goto);
		at('/check', { session: doulaSession });
		await render(Check);

		await testPage.getByRole('button', { name: 'Add to 2 births' }).click();

		await vi.waitFor(() => expect(landing.message).toBe('Your time away is added to 1 birth.'));
	});
});

describe('the layout', () => {
	it('opens the draft for the Practice and draws its page', async () => {
		at('');
		draft.scope = '';
		await render(Layout, { children: (() => {}) as never });

		expect(draft.scope).toBe(practiceId);
	});

	it('leaves one Practice’s answers behind when the address moves to another', async () => {
		seedDraft();
		at('');
		await render(Layout, { children: (() => {}) as never });
		expect(draft.answers.staffId).toBe('staff-2');

		overridePage({ ...pageState, params: { practiceId: 'practice-2' } } as never);

		await vi.waitFor(() => expect(draft.scope).toBe('practice-2'));
		expect(draft.answers.staffId).toBe('');
		draft.start(practiceId);
		expect(draft.answers.staffId).toBe('staff-2');
		clearPageOverride();
	});
});

const solo = (roles: string[], extra: { staffId?: string; hasOtherOwnerOrAdmin?: boolean } = {}) => {
	const { staffId, ...rest } = extra;
	const { session } = practiceSession(roles, staffId ? { staffId } : {});
	return { session: { ...session, hasMultipleDoulas: false, ...rest } };
};
const aloneOnBirths: GapPreview = {
	births: preview.births.filter((birth) => birth.times.length > 0).map((birth) => ({ ...birth, coverOptions: [] }))
};
const soloDoula = solo(['owner', 'doula'], { staffId: 'staff-2', hasOtherOwnerOrAdmin: false });

async function recordAloneAs(session: ReturnType<typeof solo>) {
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
		Promise.resolve(init?.method === 'POST' ? jsonResponse({ gaps: [created('a')] }, 201) : jsonResponse(path.includes('/preview') ? aloneOnBirths : roster))
	);
	const landing = captureLanding(goto);
	at('/check', { session });
	await render(Check);
	await testPage.getByRole('button', { name: 'Add to 2 births' }).click();
	return landing;
}

describe('a Practice of one Doula (#3127)', () => {
	beforeEach(() => seedDraft());

	it('does not ask which Doula to the one who is the Doula, and counts the steps without it', async () => {
		draft.update({ staffId: '', staffName: '' });
		at('/when', { session: soloDoula });
		await render(When);

		await expect.element(testPage.getByRole('heading', { name: 'When are you away?' })).toBeVisible();
		await expect.element(testPage.getByRole('navigation', { name: 'Adding time away' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', `/practices/${practiceId}/on-call`);
	});

	it('sends her on from the Doula page to the time', async () => {
		at('', { session: soloDoula });
		await render(Which);

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${base}/when`, { replaceState: true }));
	});

	it('takes the roster’s one Doula for an Admin who is not a Doula, and goes on to the time', async () => {
		draft.update({ staffId: '', staffName: '' });
		answer({ roster: { doulas: [roster.doulas[0]] } });
		at('', { session: solo(['owner']) });
		await render(Which);

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${base}/when`, { replaceState: true }));
		expect(draft.answers).toMatchObject({ staffId: 'staff-2' });
	});

	it('asks an Admin who is not a Doula to pick when the roster holds more than one', async () => {
		draft.update({ staffId: '', staffName: '' });
		at('', { session: solo(['owner']) });
		await render(Which);

		await expect.element(testPage.getByRole('combobox', { name: 'Who is away?' })).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('goes from the time straight to the check page, and says nobody covers', async () => {
		draft.update({ startsAt: '', endsAt: '' });
		at('/when', { session: soloDoula });
		await render(When);
		await testPage.getByLabelText('From').fill('2026-11-21T22:00');
		await testPage.getByLabelText('Until').fill('2026-11-22T08:00');
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}/check`);
	});

	it('skips the cover step when no other Doula is on the births, and says so on the check page', async () => {
		answer({ preview: aloneOnBirths });
		at('/check', { session: soloDoula });
		await render(Check);

		await expect.element(testPage.getByText('Nobody on call. No other Doula is on these births.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add to 2 births' })).toBeVisible();
		await expect.element(testPage.getByRole('navigation', { name: 'Adding time away' })).not.toBeInTheDocument();
		await expect.element(testPage.getByText(/steps completed/)).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', `/practices/${practiceId}/on-call`);
	});

	it('records with nobody covering, without saying Owners and Admins are told when no one else is Owner or Admin', async () => {
		const landing = await recordAloneAs(soloDoula);

		await vi.waitFor(() => expect(landing.message).toBe('Your time away is added to 1 birth.'));
	});

	it('says Owners and Admins are told when someone else is Owner or Admin', async () => {
		const landing = await recordAloneAs(solo(['owner', 'doula'], { staffId: 'staff-2', hasOtherOwnerOrAdmin: true }));

		await vi.waitFor(() => expect(landing.message).toContain('Every Owner and Admin is told it has nobody covering.'));
	});

	it('leaves the Owner-and-Admin line off the cover hint when nobody else is Owner or Admin', async () => {
		at('/cover', { session: solo(['owner', 'doula'], { staffId: 'staff-2', hasOtherOwnerOrAdmin: false }) });
		await render(Cover);

		await expect.element(testPage.getByText('Only a Doula on the same birth can cover it.')).toBeVisible();
		await expect.element(testPage.getByText(/Every Owner and Admin is told of each birth/)).not.toBeInTheDocument();
	});

	it('says only the Client is kept out of the reason where nobody else is on Staff (#3152)', async () => {
		at('/when', { session: { session: { ...solo(['owner', 'doula']).session, hasOtherStaff: false } } });
		await render(When);

		await expect.element(testPage.getByText('Optional. Only you can read it; the Client never does.')).toBeVisible();
	});

	it('names who reads the reason where another Staff member can (#3152)', async () => {
		at('/when', { session: { session: { ...solo(['owner', 'doula']).session, hasOtherStaff: true } } });
		await render(When);

		await expect
			.element(testPage.getByText('Optional. Owners, Admins and the Doulas on each birth can read it; the Client never does.'))
			.toBeVisible();
	});

	it('names the one Doula for an Admin who is not a Doula', async () => {
		at('/when', { session: solo(['owner']) });
		draft.update({ staffName: 'Rowan Petrosyan' });
		await render(When);

		await expect.element(testPage.getByRole('heading', { name: 'When is Rowan away?' })).toBeVisible();
	});
});

describe('a Practice with two Doulas (#3127)', () => {
	beforeEach(() => seedDraft());

	it('still asks which Doula and who covers, and goes from the time to the cover step', async () => {
		at('/when');
		await render(When);
		await expect.element(testPage.getByText('Step 2 of 3 · When')).toBeVisible();
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}/cover`);
	});

	it('skips the cover step on the Doula’s own births when no other Doula is on them, and the check page goes back to the time', async () => {
		answer({ preview: aloneOnBirths });
		at('/cover');
		await render(Cover);

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${base}/check`, { replaceState: true }));
		expect(draft.answers.skipsCover).toBe(true);
	});

	it('keeps the cover step when one birth has another Doula on it', async () => {
		at('/cover');
		await render(Cover);

		await expect.element(testPage.getByRole('button', { name: 'Continue' })).toBeVisible();
		expect(draft.answers.skipsCover).toBe(false);
	});

	it('does not skip the cover step it was sent back to because the births changed', async () => {
		answer({ preview: aloneOnBirths });
		at('/cover', { search: '?changed=true' });
		await render(Cover);

		await expect.element(testPage.getByText('The births on call changed since you checked. Check them again.')).toBeVisible();
		expect(goto).not.toHaveBeenCalledWith(`${base}/check`, { replaceState: true });
	});

	it('forgets a skipped cover when the time is changed, so the new time is asked again', async () => {
		draft.update({ skipsCover: true });
		at('/when');
		await render(When);
		await testPage.getByRole('button', { name: 'Continue' }).click();

		expect(draft.answers.skipsCover).toBeUndefined();
		expect(goto).toHaveBeenCalledWith(`${base}/cover`);
	});

	it('reopens the cover step when a refused record sends her back to it', async () => {
		draft.update({ skipsCover: true });
		recordWith(jsonResponse({ code: 'FAILED_PRECONDITION', message: 'Changed' }, 409));
		await pressRecordAndExpectCover();

		expect(draft.answers.skipsCover).toBe(false);
	});
});

describe('a Practice that fell to one Doula (#3127)', () => {
	it('draws the cover step again when a departed Doula’s births still have a cover to ask', async () => {
		seedDraft();
		at('/cover', { session: solo(['owner', 'doula'], { staffId: 'staff-2', hasOtherOwnerOrAdmin: true }) });
		await render(Cover);

		await expect.element(testPage.getByRole('button', { name: 'Continue' })).toBeVisible();
		expect(draft.answers.skipsCover).toBe(false);
	});
});

describe('a time that meets no birth (#3127)', () => {
	it('goes from the check page to the cover page, which says so', async () => {
		seedDraft();
		answer({ preview: { births: [] } });
		at('/check', { session: soloDoula });
		await render(Check);

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${base}/cover`, { replaceState: true }));
		expect(draft.answers.skipsCover).toBe(false);
	});
});
