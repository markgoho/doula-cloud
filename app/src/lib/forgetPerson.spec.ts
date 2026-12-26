import { signOut } from 'firebase/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goto } from '#testing/routePage.js';
import { accountRead } from './accountRead.svelte.js';
import { apiFetch, apiFetchWithSession } from './api.js';
import { cannotBeReachedDraft } from './cannotBeReachedDraft.svelte.js';
import { blankClientFields } from './client.js';
import { doulaRoster } from './doulaRoster.js';
import { editMergeDraft } from './editMergeDraft.svelte.js';
import { forgetPerson } from './forgetPerson.js';
import { heldRead, hold, holdScope, writesSoFar } from './heldReads.svelte.js';
import { intakeDraft } from './intakeDraft.svelte.js';
import { handOffRequestToIntake, handOffToIntake, takeIntakeHandoff, takeIntakeRequest } from './intakeHandoff.js';
import { DELETE_LOGIN } from './loginDeletion.js';
import { automaticHue, hueOfPerson, rememberPracticeColors } from './personHue.js';
import { pictureAddress, rememberPictureAddress } from './personPictures.svelte.js';
import { noteSessionRead, sessionHeldFor } from './practiceSession.js';
import { knownName, rememberRecordNames } from './recordNames.svelte.js';
import { portalLoginAfterRefusal, staffLoginAfterRefusal, staffLoginAfterSessionEnded } from './sessionEnded.js';
import { SIGN_OUT, SIGN_OUT_OF_EVERY_DEVICE } from './signOut.js';
import { signOutTo } from './signOutTo.js';
import { noteNoSignal, signalState } from './signalState.svelte.js';
import { keepTyped, typed } from './typedForms.js';

vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));
vi.mock('./firebase.js', () => import('#testing/firebaseMock.js'));

const PRACTICE = 'practice-1';
const CONTACT = { name: 'Millie Boyd', dateOfBirth: '', email: 'millie@example.test', phone: '' };

/**
Every read this tab can hold of one person, each in its own store.
*/
function holdEverything() {
	holdScope('staff s-1 practice-1');
	hold('overview', 'held', writesSoFar());
	accountRead.latest = Promise.resolve({ ok: false, message: 'held', isSignedOut: false });
	doulaRoster.latest = { practiceId: PRACTICE, readAt: 0, read: Promise.resolve({ doulas: [], isRosterUnavailable: false }) };
	noteSessionRead({ practiceId: PRACTICE });
	rememberRecordNames([{ engagementId: 'e-1', name: 'Millie Boyd' }]);
	rememberPictureAddress('s-1', '/picture');
	rememberPracticeColors([{ staffId: 's-1', color: 'plum' }]);
	handOffToIntake(PRACTICE, CONTACT);
	handOffRequestToIntake(PRACTICE, 'request-1');
	noteNoSignal(1);
	keepTyped('a form', { note: 'Millie' });
	intakeDraft.start(PRACTICE);
	intakeDraft.update({ givenName: 'Millie' });
	editMergeDraft.open('client-1', { ...blankClientFields(), givenName: 'Millie' }, []);
	cannotBeReachedDraft.start(PRACTICE);
	cannotBeReachedDraft.update({ reason: "Millie's birth" });
}

function whatIsHeld(): string[] {
	const held = {
		page: heldRead('overview'),
		account: accountRead.latest,
		roster: doulaRoster.latest,
		session: sessionHeldFor(PRACTICE),
		name: knownName('e-1'),
		picture: pictureAddress('s-1'),
		color: hueOfPerson('s-1') === automaticHue('s-1') ? undefined : 'picked',
		handoff: takeIntakeHandoff(PRACTICE),
		request: takeIntakeRequest(PRACTICE),
		savedAt: signalState.savedAt,
		typed: typed('a form'),
		intake: intakeDraft.answers.givenName || undefined,
		duplicate: editMergeDraft.fields.givenName || undefined,
		away: cannotBeReachedDraft.answers.reason || undefined
	};
	return Object.entries(held)
		.filter(([, value]) => value !== undefined)
		.map(([name]) => name);
}

const EVERYTHING = ['page', 'account', 'roster', 'session', 'name', 'picture', 'color', 'handoff', 'request', 'savedAt', 'typed', 'intake', 'duplicate', 'away'];

function answerWith(answer: () => Response) {
	vi.stubGlobal('fetch', vi.fn(async () => answer()));
}

const status = (code: number, body: object = {}) => () =>
	code === 204 ? new Response(undefined, { status: code }) : Response.json(body, { status: code });

beforeEach(() => {
	forgetPerson();
	goto.mockReset();
	vi.stubGlobal('location', { pathname: '/practices/practice-1', search: '', hash: '' });
	holdEverything();
});

afterEach(() => {
	forgetPerson();
	vi.unstubAllGlobals();
});

const refusedRead = () => apiFetchWithSession('/api/practices/practice-1/clients');

describe('what a session leaves in this tab (#4478)', () => {
	it.each([
		['Sign out', status(204), () => signOutTo('/(signed-out)/login', { act: SIGN_OUT })],
		['Sign out of every device', status(204), () => signOutTo('/portal/(signed-out)/login', { act: SIGN_OUT_OF_EVERY_DEVICE })],
		['deleting the login', status(204), () => signOutTo('/(signed-out)/login', { act: DELETE_LOGIN })],
		['a sign-out asked for once it had ended', status(401), () => signOutTo('/(signed-out)/login', { act: DELETE_LOGIN })],
		['a refused read', status(401), refusedRead],
		['a refused Staff load', status(401), () => staffLoginAfterRefusal('/practices/practice-1')],
		['a refused portal load', status(401), () => portalLoginAfterRefusal('/portal/engagements/e-1')],
		['removing the second factor', status(204), () => staffLoginAfterSessionEnded()]
	])('is nothing after %s', async (_name, answer, end) => {
		answerWith(answer);

		await end();

		expect(whatIsHeld()).toEqual([]);
	});

	it('is nothing after a refused read, though Firebase cannot sign out', async () => {
		answerWith(status(401));
		vi.mocked(signOut).mockRejectedValueOnce(new Error('no Firebase'));

		await expect(refusedRead()).rejects.toThrow('no Firebase');

		expect(whatIsHeld()).toEqual([]);
	});

	it.each([
		['the service fails', status(503), refusedRead],
		['a role is refused', status(403, { code: 'FORBIDDEN' }), refusedRead],
		['a second factor is asked for', status(403, { code: 'MFA_REQUIRED' }), refusedRead],
		['a sign-out fails', status(503), () => signOutTo('/(signed-out)/login')],
		[
			'there is no signal',
			() => {
				throw new TypeError('Failed to fetch');
			},
			async () => {
				await expect(apiFetch('/api/practices/practice-1/clients')).rejects.toThrow(TypeError);
			}
		]
	])('is all still there when %s', async (_name, answer, ask) => {
		answerWith(answer);

		await ask();

		expect(whatIsHeld()).toEqual(EVERYTHING);
	});
});
