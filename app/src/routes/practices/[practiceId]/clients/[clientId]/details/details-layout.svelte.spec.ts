import { forgetTypedForms } from '#lib/typedForms.js';
import { createRawSnippet } from 'svelte';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { clientDetails } from '#lib/clientDetailsFlow.svelte.js';
import { expectNeedsConnection } from '#lib/testReadFailure.js';
import { jsonResponse } from '#lib/testResponse.js';
import Layout from './+layout.svelte';
import { clientId, practiceId, record, seedDetails } from './detailsFixture.js';
import { load } from './+page.js';
import { RefusalError } from '#lib/formErrors.js';
import { portalEnd } from '#lib/portalEndConsent.svelte.js';
import { detailsSave } from './detailsSave.svelte.js';
import { apiFetchWithSession, goto, pageState } from '#testing/routePage.js';

/*
 * The layout every question of a Client's details journey sits in, and
 * the door in front of it (#1610). What the questions themselves do is
 * `client-details.svelte.spec.ts`'s.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/routePage.js'));

/**
Opens the journey for her and answers her record's read with `body`.
*/
async function setup(body: unknown = record, status = 200) {
	Object.assign(pageState, {
		params: { practiceId, clientId },
		url: new URL(`https://example.test/practices/${practiceId}/clients/${clientId}/details/email`)
	});
	clientDetails.open(clientId, undefined);
	apiFetchWithSession.mockResolvedValue(jsonResponse(body, status));
	await render(Layout, {
		children: createRawSnippet(() => ({ render: () => '<p>the email question</p>' }))
	});
}

beforeEach(() => {
	goto.mockReset();
	apiFetchWithSession.mockReset();
	forgetTypedForms();
	// The Practice's template is already read; only her record is not.
	seedDetails();
});

describe('the details layout', () => {
	it('reads her record and shows the question', async () => {
		await setup();

		await expect.element(testPage.getByText('the email question')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/practices/${practiceId}/clients/${clientId}`);
		expect(clientDetails.draft.answers.email).toBe(record.email);
	});

	it('says why nothing can be added to an erased record', async () => {
		await setup({ ...record, standing: 'erased', erasedAt: '2026-09-01T00:00:00Z' });

		await expect.element(testPage.getByText('no details can be added')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Client details' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: "Back to the Client's record" }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/${clientId}`);
		await expect.element(testPage.getByText('the email question')).not.toBeInTheDocument();
	});

	it('sends a merged record to the record it became', async () => {
		await setup({ id: clientId, standing: 'merged', mergedInto: 'client-2' });

		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients/client-2`)
		);
		await expect.element(testPage.getByText('the email question')).not.toBeInTheDocument();
	});

	// A contractor Doula not attached to her reads a 404 too, the same as
	// a Client that does not exist, so she learns nothing either way.
	it.each([
		[404, "This Client can't be found"],
		[400, 'invalid client id']
	])('says the page is not found, with a way back, for a %i on a Client that is not there', async (status, message) => {
		await setup({ code: 'NOT_FOUND', message }, status);

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Go to your Practice overview' }))
			.toHaveAttribute('href', `/practices/${practiceId}`);
		await expect.element(testPage.getByText(message)).not.toBeInTheDocument();
		await expect.element(testPage.getByText('the email question')).not.toBeInTheDocument();
	});

	it('shows the refusal of a read refused for another reason', async () => {
		await setup({ code: 'PERMISSION_DENIED', message: 'You cannot change this Client.' }, 403);

		await expect.element(testPage.getByText('You cannot change this Client.')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Client details' })).toBeVisible();
	});

	it('says it needs a connection with a way to try again and a way back, never the raw error', async () => {
		Object.assign(pageState, {
			params: { practiceId, clientId },
			url: new URL(`https://example.test/practices/${practiceId}/clients/${clientId}/details/email`)
		});
		clientDetails.open(clientId, undefined);
		apiFetchWithSession.mockRejectedValue(new TypeError('Failed to fetch'));
		await render(Layout, {
			children: createRawSnippet(() => ({ render: () => '<p>the email question</p>' }))
		});

		await expectNeedsConnection(`/practices/${practiceId}/clients/${clientId}#details`);

		apiFetchWithSession.mockResolvedValue(jsonResponse(record));
		await testPage.getByRole('button', { name: 'Try again' }).click();

		await expect.element(testPage.getByText('the email question')).toBeVisible();
	});

	it('says the record could not be loaded when the read fails, with a way to try again', async () => {
		await setup({ error: 'boom' }, 503);

		await expect.element(testPage.getByText("We couldn't load this page.")).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: "Back to the Client's record" })).toBeVisible();
	});

	// #2048: the save's name-substitution question, asked here for
	// whichever page saved. What it does is `client-details.svelte.spec.ts`'s.
	it('names at most three matches, so the dialog never scrolls (ADR-0077)', async () => {
		await setup();
		detailsSave.matches = ['client-2', 'client-3', 'client-4', 'client-5', 'client-6'].map((id) => ({
			...record,
			id,
			createdAt: '2024-03-04T15:00:00Z',
			engagements: [],
			wouldSurvive: true
		}));
		detailsSave.isConflictOpen = true;

		await expect.element(testPage.getByText(/and 2 more\. Saving keeps/)).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
	});

	it('clears the substitution question when it is canceled', async () => {
		await setup();
		detailsSave.matches = [{ ...record, id: 'client-2', createdAt: '2024-03-04T15:00:00Z', engagements: [], wouldSurvive: true }];
		detailsSave.overrideError = 'refused before';
		detailsSave.isConflictOpen = true;

		await expect.element(testPage.getByRole('dialog', { name: 'Possible duplicate Client' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('dialog')).not.toBeInTheDocument();
		expect(detailsSave.matches).toEqual([]);
		expect(detailsSave.overrideError).toBe('');
	});

	// #4318: the save that would end portal access is asked about here.
	it('asks before a save ends portal access, and sends it again on yes', async () => {
		await setup();
		const send = vi.fn(async (isEndConfirmed: boolean) => {
			if (!isEndConfirmed) throw new RefusalError('Saving ends that access.', undefined, 409, 'PORTAL_ACCESS_WOULD_END');
			return 'saved';
		});
		const result = portalEnd.run(send);

		await expect.element(testPage.getByRole('dialog', { name: 'End portal access?' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Save and end access' }).click();

		await expect(result).resolves.toBe('saved');
	});
});

/**
Walks through the door, with the query a link put on it, and returns the
redirect it threw.
*/
async function opened(search = '', body: unknown = record, status = 200) {
	apiFetchWithSession.mockResolvedValue(jsonResponse(body, status));
	try {
		await load({
			params: { practiceId, clientId },
			url: new URL(`https://example.test/practices/${practiceId}/clients/${clientId}/details${search}`)
		} as Parameters<typeof load>[0]);
	} catch (error) {
		return error;
	}
}

const details = `/practices/${practiceId}/clients/${clientId}/details`;
const everyDetail = {
	...record,
	preferredName: 'Annie',
	dateOfBirth: '1988-02-09',
	phone: '+15855550142',
	resolvedFields: []
};

describe('the door', () => {
	it('starts again from the record on file and opens the first question with no answer', async () => {
		clientDetails.draft.update({ phone: 'typed on an earlier visit' });
		const unanswered = { ...everyDetail, dateOfBirth: '' };

		expect(await opened('', unanswered)).toEqual(
			expect.objectContaining({ status: 307, location: `${details}/date-of-birth` })
		);
		expect(clientDetails.draft.answers.phone).toBe('(585) 555-0142');
		expect(clientDetails.engagementId).toBeUndefined();
	});

	it('opens the name first while the preferred name is blank', async () => {
		expect(await opened('', { ...everyDetail, preferredName: '' })).toEqual(
			expect.objectContaining({ status: 307, location: `${details}/name` })
		);
	});

	it('skips the questions that have an answer, and goes to a Practice section with a blank one', async () => {
		const blankAnswer = {
			...everyDetail,
			resolvedFields: [
				{ fieldId: 'referral', label: 'Referral', type: 'short_text', value: 'A sister' },
				{ fieldId: 'birthplace', label: 'Planned place of birth', type: 'single_select' }
			]
		};

		expect(await opened('', blankAnswer)).toEqual(
			expect.objectContaining({ location: `${details}/sections/0` })
		);
	});

	it('sends a record with nothing missing to the record, since there is no run to take', async () => {
		expect(await opened('', everyDetail)).toEqual(
			expect.objectContaining({ status: 307, location: `/practices/${practiceId}/clients/${clientId}#details` })
		);
	});

	it('sends a run opened from an Engagement back to that Engagement when nothing is missing', async () => {
		expect(await opened('?engagement=engagement-1', everyDetail)).toEqual(
			expect.objectContaining({ location: `/practices/${practiceId}/engagements/engagement-1#details` })
		);
		expect(clientDetails.engagementId).toBe('engagement-1');
	});

	it('opens the first question when the record cannot be read, and lets the layout say why', async () => {
		expect(await opened('', { code: 'NOT_FOUND', message: "This Client can't be found" }, 404)).toEqual(
			expect.objectContaining({ location: `${details}/date-of-birth` })
		);
	});

	// #2048: each Change on her record names its question, and the door does
	// not read her record to open it.
	it.each([['email'], ['sections/1']])('opens the one question %s a Change on her record names', async (slug) => {
		clientDetails.draft.update({ phone: 'typed on an earlier visit' });
		apiFetchWithSession.mockClear();

		expect(await opened(`?step=${encodeURIComponent(slug)}`)).toEqual(
			expect.objectContaining({ status: 307, location: `${details}/${slug}?from=record` })
		);
		expect(clientDetails.draft.answers.phone).toBe('');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('carries the box an Add on her record names to the question, and only an id', async () => {
		expect(await opened('?step=name&field=details-preferred-name')).toEqual(
			expect.objectContaining({ location: `${details}/name?from=record&field=details-preferred-name` })
		);
		expect(await opened(`?step=name&field=${encodeURIComponent('../x')}`)).toEqual(
			expect.objectContaining({ location: `${details}/name?from=record` })
		);
	});

	it('takes a step the journey does not have for the run', async () => {
		expect(await opened('?step=check', everyDetail)).toEqual(
			expect.objectContaining({ location: `/practices/${practiceId}/clients/${clientId}#details` })
		);
	});
});
