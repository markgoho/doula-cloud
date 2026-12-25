import { defined } from '#testing/defined.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { fixToday } from '#testing/fixedToday.js';
import { describe, expect, it, vi } from 'vitest';

import { errorsFromCause } from './formErrors.js';
import type { Fetcher } from './fetcher.js';
import { jsonResponse } from './testResponse.js';
import {
	attachDoula,
	attachDoulaWords,
	attachSelf,
	birthOutcomeEffects,
	birthOutcomeLabel,
	birthOutcomeWords,
	changeEngagementDueDate,
	changeEngagementKind,
	changeEngagementStatus,
	createVisit,
	downloadAttachment,
	carePhaseWords,
	engagementStatusText,
	loadAttachmentPreviews,
	loadEngagement,
	loadEngagementOffersOrNone,
	loadMessagesPage,
	loadVisitsPage,
	reassignVisit,
	recordBirthOutcome,
	saveVisitNotes,
	saveVisitPlace,
	saveVisitTiming,
	saveVisitType,
	scheduleVisit,
	toldWords,
	sendMessage,
	sendPortalInvite,
	takenOffMessage,
	takeOffDoula,
	takeOffWords,
	visitPlaceLabel,
	visitPlaces,
	visitTimingText,
	visitTypeLabel,
	yourFeeRows,
	type EngagementReference,
	type Visit
} from './engagementDetail.js';

vi.mock('./api.js', () => import('#testing/apiMock.js'));

const reference: EngagementReference = { practiceId: 'practice-1', engagementId: 'engagement-1' };
const base = '/api/practices/practice-1/engagements/engagement-1';

describe('loadEngagement', () => {
	it('reads the Engagement', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ clientName: 'Tasha Bell' }));

		const detail = await loadEngagement(fetcher, reference);

		expect(fetcher).toHaveBeenCalledWith(base);
		expect(detail.clientName).toBe('Tasha Bell');
	});

	it('throws a refusal, so load turns it into the route error', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not permitted to read this', 403));

		await expect(loadEngagement(fetcher, reference)).rejects.toThrow('not permitted to read this');
	});
});

const aVisit = (visitId: string): Visit => ({
	visitId,
	staffId: 's1',
	staffName: 'Maya',
	createdAt: '2027-01-01',
	type: 'prenatal',
	isOffEngagement: false
});

describe('loadVisitsPage', () => {
	it('reads the first page without a cursor parameter', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadVisitsPage(fetcher, reference, '');

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits`);
	});

	it('sends a cursor in a POST body, never in the address (#4011)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadVisitsPage(fetcher, reference, 'a b/c');

		const [path, init] = defined(sentRequests(fetcher)[0]);
		expect(path).toBe(`${base}/visits/list`);
		expect(init?.method).toBe('POST');
		expect(sentJson(init)).toEqual({ cursor: 'a b/c' });
	});

	it('throws a refusal, so PaginatedList can catch it', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(loadVisitsPage(fetcher, reference, '')).rejects.toThrow('nope');
	});

	it('keeps the endpoint order, newest first', async () => {
		const visits: Visit[] = [
			{ visitId: 'v2', staffId: 's1', staffName: 'Maya', createdAt: '2027-02-01', type: 'prenatal', isOffEngagement: false },
			{ visitId: 'v1', staffId: 's1', staffName: 'Maya', createdAt: '2027-01-01', type: 'prenatal', isOffEngagement: false }
		];
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: visits, hasMore: false }));

		const page = await loadVisitsPage(fetcher, reference, '');

		expect(page.items.map((v) => v.visitId)).toEqual(['v2', 'v1']);
	});

	it('serves the upcoming run and the Earlier run apart, with items the Earlier run', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse({
				upcoming: [aVisit('soon'), aVisit('later')],
				items: [aVisit('past')],
				nextCursor: 'c1',
				hasMore: true,
				next: aVisit('soon')
			})
		);

		const page = await loadVisitsPage(fetcher, reference, '');

		expect(page.upcoming.map((v) => v.visitId)).toEqual(['soon', 'later']);
		expect(page.earlier.map((v) => v.visitId)).toEqual(['past']);
		expect(page.items.map((v) => v.visitId)).toEqual(['past']);
		expect(page.nextCursor).toBe('c1');
		expect(page.next?.visitId).toBe('soon');
	});

	it('reads a later page, which carries no upcoming, as the Earlier run alone', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse({
				upcoming: [],
				items: [{ visitId: 'older', staffId: 's1', staffName: 'Maya', createdAt: '2026-12-01', type: 'prenatal', isOffEngagement: false }],
				hasMore: false
			})
		);

		const page = await loadVisitsPage(fetcher, reference, 'c1');

		expect(page.upcoming).toEqual([]);
		expect(page.items.map((v) => v.visitId)).toEqual(['older']);
	});
});

describe('loadMessagesPage', () => {
	// The one list on this page whose order is flipped: the BFF answers
	// newest-first like every other cursor list, but a thread reads
	// oldest-at-the-top. This used to be a bare .toReversed() inline in the
	// route, where nothing said why.
	it('reverses the page, because a thread reads oldest first', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse({
				items: [{ messageId: 'newest' }, { messageId: 'oldest' }],
				nextCursor: 'c1',
				hasMore: true
			})
		);

		const page = await loadMessagesPage(fetcher, reference, '');

		expect(page.items.map((m) => m.messageId)).toEqual(['oldest', 'newest']);
		expect(page.nextCursor).toBe('c1');
		expect(page.hasMore).toBe(true);
	});

	// Older messages page backwards from a cursor, which is the prepend
	// this list does instead of PaginatedList's append.
	it('encodes a cursor onto the older page', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadMessagesPage(fetcher, reference, 'a b/c');

		expect(fetcher).toHaveBeenCalledWith(`${base}/messages?cursor=a+b%2Fc`);
	});

	it('names the request a Message closes, in either body', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ messageId: 'm3' }));

		await sendMessage(fetcher, reference, 'done', undefined, 'r1');
		await sendMessage(fetcher, reference, 'done', new File(['x'], 'a.png', { type: 'image/png' }), 'r1');

		const [, json] = fetcher.mock.calls[0] as [string, RequestInit];
		const [, form] = fetcher.mock.calls[1] as [string, RequestInit];
		expect(JSON.parse(json.body as string)).toEqual({ body: 'done', closesVisitRequestId: 'r1' });
		expect((form.body as FormData).get('closesVisitRequestId')).toBe('r1');
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(loadMessagesPage(fetcher, reference, '')).rejects.toThrow('nope');
	});
});

function blobResponse(): Response {
	return new Response(new Blob(['x'], { type: 'image/png' }), { status: 200 });
}

describe('loadAttachmentPreviews', () => {
	it('fetches only the image attachments not already loaded', async () => {
		const fetcher = vi.fn().mockResolvedValue(blobResponse());

		const { urls } = await loadAttachmentPreviews(
			fetcher,
			reference,
			[
				{ messageId: 'has-image', attachmentContentType: 'image/png' },
				{ messageId: 'has-pdf', attachmentContentType: 'application/pdf' },
				{ messageId: 'no-attachment' },
				{ messageId: 'already-here', attachmentContentType: 'image/jpeg' }
			],
			{ 'already-here': 'blob:existing' }
		);

		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(fetcher).toHaveBeenCalledWith(`${base}/messages/has-image/attachment`);
		expect(Object.keys(urls)).toEqual(['has-image']);
	});

	// A thumbnail that will not load is a missing image, not a broken
	// thread, so the refusal is an empty URL rather than a throw.
	it('says an attachment the caller may not read did not load', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		const { urls } = await loadAttachmentPreviews(
			fetcher,
			reference,
			[{ messageId: 'refused', attachmentContentType: 'image/png' }],
			{}
		);

		expect(urls).toEqual({ refused: '' });
	});

	it('returns the new URLs rather than mutating what it was given', async () => {
		const fetcher = vi.fn().mockResolvedValue(blobResponse());
		const existing = { 'already-here': 'blob:existing' };

		const { urls } = await loadAttachmentPreviews(
			fetcher,
			reference,
			[{ messageId: 'fresh', attachmentContentType: 'image/png' }],
			existing
		);

		expect(existing).toEqual({ 'already-here': 'blob:existing' });
		expect(Object.keys(urls)).toEqual(['fresh']);
	});
});

describe('loadEngagementOffersOrNone', () => {
	it('returns the offers the injected read answers with', async () => {
		const fetcher = vi.fn();
		const loadOffers = vi.fn().mockResolvedValue([{ offerId: 'o1' }]);

		expect(await loadEngagementOffersOrNone(fetcher, reference, loadOffers)).toEqual([
			{ offerId: 'o1' }
		]);
		expect(loadOffers).toHaveBeenCalledWith(fetcher, 'practice-1', 'engagement-1');
	});

	// The read is Owner/Admin. Its refusal is what tells the page the
	// caller is a Doula, and a Doula may not read who else was offered her
	// work -- so the section is left out rather than shown broken.
	it('answers undefined when the Offers read refuses', async () => {
		const fetcher = vi.fn();
		const loadOffers = vi.fn().mockRejectedValue(new Error('not permitted to read this'));

		expect(await loadEngagementOffersOrNone(fetcher, reference, loadOffers)).toBeUndefined();
	});
});

describe('changeEngagementStatus', () => {
	it('patches the status alone for a move that is not completing', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ status: 'active', statusMoves: ['completed'] }));

		const result = await changeEngagementStatus(fetcher, reference, 'active');

		expect(fetcher).toHaveBeenCalledWith(`${base}/status`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ status: 'active' })
		});
		expect(result).toEqual({ status: 'active', statusMoves: ['completed'] });
	});

	it('sends the ending reason and note when completing', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ status: 'completed', statusMoves: ['active'] }));

		await changeEngagementStatus(fetcher, reference, 'completed', 'care_complete', 'Baby arrived safely.');

		expect(fetcher).toHaveBeenCalledWith(`${base}/status`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				status: 'completed',
				endingReason: 'care_complete',
				endingNote: 'Baby arrived safely.'
			})
		});
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('endingReason is required', 400));

		await expect(changeEngagementStatus(fetcher, reference, 'completed')).rejects.toThrow(
			'endingReason is required'
		);
	});
});

describe('changeEngagementKind', () => {
	it('puts the target kind', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ engagementId: 'engagement-1', kind: 'postpartum' }));

		const result = await changeEngagementKind(fetcher, reference, 'postpartum');

		expect(fetcher).toHaveBeenCalledWith(`${base}/kind`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ kind: 'postpartum' })
		});
		expect(result).toEqual({ engagementId: 'engagement-1', kind: 'postpartum' });
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('Only an Owner, Admin or Doula can do that', 403));

		await expect(changeEngagementKind(fetcher, reference, 'postpartum')).rejects.toThrow(
			'Only an Owner, Admin or Doula can do that'
		);
	});
});

describe('changeEngagementDueDate', () => {
	it('puts the new due date, and answers with the one now held', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ engagementId: 'engagement-1', dueDate: '2027-03-15' }));

		const result = await changeEngagementDueDate(fetcher, reference, '2027-03-15');

		expect(fetcher).toHaveBeenCalledWith(`${base}/due-date`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ dueDate: '2027-03-15' })
		});
		expect(result).toEqual({ dueDate: '2027-03-15' });
	});

	it('throws a refusal that keeps the field it names', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse(
				{
					code: 'INVALID_ARGUMENT',
					message: 'The due date must be a calendar day, YYYY-MM-DD',
					details: { dueDate: 'Enter the due date as a real date, like 2027-04-23' }
				},
				400
			)
		);

		let refusal: unknown;
		try {
			await changeEngagementDueDate(fetcher, reference, 'soon');
		} catch (error) {
			refusal = error;
		}

		expect(errorsFromCause(refusal, { dueDate: 'due-date-month' })).toEqual([
			{ message: 'Enter the due date as a real date, like 2027-04-23', targetId: 'due-date-month' }
		]);
	});
});

// #1598: the reader puts herself on the Engagement.
describe('attachSelf', () => {
	it('puts with no body, and answers who is on the Engagement', async () => {
		const answer = {
			engagementId: 'engagement-1',
			doulas: [{ staffId: 'staff-1', name: 'Hana Kim', openVisits: 0 }],
			canAttachSelf: false
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(answer));

		const result = await attachSelf(fetcher, reference);

		expect(fetcher).toHaveBeenCalledWith(`${base}/attachments/me`, { method: 'PUT' });
		expect(result).toEqual({ doulas: answer.doulas, canAttachSelf: false });
	});

	it('throws a refusal', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse('You contract for this Practice, so you take on work by accepting an Offer.', 403));

		await expect(attachSelf(fetcher, reference)).rejects.toThrow(
			'You contract for this Practice, so you take on work by accepting an Offer.'
		);
	});
});

// #2230: an Owner or an Admin puts a named Doula on the Engagement.
describe('attachDoula', () => {
	it('puts with no body at her own path, and answers who is on the Engagement', async () => {
		const answer = {
			engagementId: 'engagement-1',
			doulas: [{ staffId: 'staff-2', name: 'Priya Raman', openVisits: 0 }],
			canAttachSelf: true
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(answer));

		const result = await attachDoula(fetcher, reference, 'staff-2');

		expect(fetcher).toHaveBeenCalledWith(`${base}/attachments/staff-2`, { method: 'PUT' });
		expect(result).toEqual({ doulas: answer.doulas, canAttachSelf: true });
	});

	it('says when the Doula is put on to be on call', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ doulas: [], canAttachSelf: false }));

		await attachDoula(fetcher, reference, 'staff-2', { isForOnCall: true });

		expect(fetcher).toHaveBeenCalledWith(`${base}/attachments/staff-2?onCall=true`, { method: 'PUT' });
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('Lena Vasquez contracts for this Practice.', 422));

		await expect(attachDoula(fetcher, reference, 'staff-3')).rejects.toThrow('Lena Vasquez contracts for this Practice.');
	});
});

// #2596: an Owner or an Admin takes a named Doula off.
describe('takeOffDoula', () => {
	it('deletes at her path, and answers who is still on the Engagement', async () => {
		const answer = { engagementId: 'engagement-1', doulas: [], canAttachSelf: true };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(answer));

		const result = await takeOffDoula(fetcher, reference, 'staff-2');

		expect(fetcher).toHaveBeenCalledWith(`${base}/attachments/staff-2`, { method: 'DELETE' });
		expect(result).toEqual({ doulas: [], canAttachSelf: true });
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('Only an Owner or an Admin can do that.', 403));

		await expect(takeOffDoula(fetcher, reference, 'staff-2')).rejects.toThrow('Only an Owner or an Admin can do that.');
	});
});

describe('takeOffWords and takenOffMessage', () => {
	const lena = { staffId: 'staff-1', name: 'Lena Vasquez' };

	it('names the act, the email and the Visits that stay', () => {
		expect(takeOffWords({ ...lena, openVisits: 3 }, false)).toEqual({
			title: 'Remove Lena Vasquez from this care?',
			consequence:
				"We will email Lena Vasquez to say so. Lena Vasquez still has 3 Visits that haven't happened yet. They stay with Lena Vasquez until you reassign them.",
			confirm: 'Remove Lena Vasquez'
		});
		expect(takenOffMessage({ ...lena, openVisits: 3 }, false)).toBe(
			"Lena Vasquez is removed from this care. We emailed Lena Vasquez to say so. 3 Visits that haven't happened yet are still Lena Vasquez's. Reassign each one under Visits."
		);
	});

	it('speaks of one Visit in the singular', () => {
		expect(takeOffWords({ ...lena, openVisits: 1 }, false).consequence).toBe(
			"We will email Lena Vasquez to say so. Lena Vasquez still has 1 Visit that hasn't happened yet. It stays with Lena Vasquez until you reassign it."
		);
		expect(takenOffMessage({ ...lena, openVisits: 1 }, false)).toContain("1 Visit that hasn't happened yet is still Lena Vasquez's. Reassign it under Visits.");
	});

	it('says nothing of an email to the person who pressed, or of Visits that are not there', () => {
		expect(takeOffWords({ ...lena, openVisits: 0 }, true).consequence).toBe('Lena Vasquez can be added back later.');
		expect(takenOffMessage({ ...lena, openVisits: 0 }, true)).toBe('Lena Vasquez is removed from this care.');
	});
});

// #2569: the question says who stays, because saving adds.
const on = (count: number) =>
	['Kimiko Nakashima', 'Priya Raman', 'Joss Adeyemi', 'Delia Marchetti', 'Rowan Petrosyan']
		.slice(0, count)
		.map((name, index) => ({ staffId: `staff-${index}`, name, openVisits: 0 }));

describe('attachDoulaWords', () => {
	it('keeps "Who is the Doula?" and "Save the Doula" where nobody is on', () => {
		expect(attachDoulaWords([])).toEqual({ question: 'Who is the Doula?', button: 'Save the Doula' });
	});

	it.each([
		[1, 'Who joins Kimiko Nakashima?'],
		[2, 'Who joins Kimiko Nakashima and Priya Raman?'],
		[3, 'Who joins Kimiko Nakashima, Priya Raman and Joss Adeyemi?'],
		[4, 'Who joins Kimiko Nakashima, Priya Raman, Joss Adeyemi and 1 other?'],
		[5, 'Who joins Kimiko Nakashima, Priya Raman, Joss Adeyemi and 2 others?']
	])('names who is on with %i on it', (count, question) => {
		expect(attachDoulaWords(on(count))).toEqual({ question, button: 'Add this Doula' });
	});
});

describe('sendPortalInvite', () => {
	it('posts and returns the invite token', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ inviteToken: 'tok-1' }));

		const created = await sendPortalInvite(fetcher, reference);

		expect(fetcher).toHaveBeenCalledWith(`${base}/portal-invite`, { method: 'POST' });
		expect(created).toEqual({ inviteToken: 'tok-1' });
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(sendPortalInvite(fetcher, reference)).rejects.toThrow('nope');
	});
});

describe('createVisit', () => {
	it('posts to the Visits endpoint with no scheduledAt', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await createVisit(fetcher, reference);

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ scheduledAt: undefined, staffId: undefined })
		});
	});

	it('posts the given scheduledAt', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await createVisit(fetcher, reference, { scheduledAt: '2027-03-15T14:30:00Z' });

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ scheduledAt: '2027-03-15T14:30:00Z', staffId: undefined })
		});
	});

	// #268: naming a colleague at creation, with no reassign step after
	// it. An absent assignee still means "for me" -- the case above.
	it('posts the named assignee', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await createVisit(fetcher, reference, { staffId: 'staff-7' });

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ scheduledAt: undefined, staffId: 'staff-7' })
		});
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(createVisit(fetcher, reference)).rejects.toThrow('nope');
	});

	// #2540: who the BFF emailed about the new Visit, or nobody.
	it('hands back who was emailed', async () => {
		const notified = vi.fn().mockResolvedValue(jsonResponse({ notifiedStaffIds: ['staff-7'] }));
		await expect(createVisit(notified, reference, { staffId: 'staff-7' })).resolves.toEqual({ notifiedStaffIds: ['staff-7'] });

		const silent = vi.fn().mockResolvedValue(jsonResponse({ notifiedStaffIds: [] }));
		await expect(createVisit(silent, reference)).resolves.toEqual({ notifiedStaffIds: [] });
	});
});

describe('toldWords', () => {
	it.each([
		[[], false, ''],
		[[], true, ' We emailed the Client to say so.'],
		[['Priya Raman'], true, ' We emailed Priya Raman and the Client to say so.'],
		[['Priya Raman', 'Jordan Reyes'], false, ' We emailed Priya Raman and Jordan Reyes to say so.']
	])('names %j and the Client (%s)', (doulas, isClientEmailed, words) => {
		expect(toldWords(doulas, isClientEmailed)).toBe(words);
	});
});

describe('scheduleVisit', () => {
	it('patches the Visit with the new scheduledAt', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await scheduleVisit(fetcher, reference, 'visit-1', { scheduledAt: '2027-03-15T14:30:00Z' });

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits/visit-1/schedule`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ scheduledAt: '2027-03-15T14:30:00Z', was: {} })
		});
	});

	it.each([true, false])('hands back whether the Client was emailed: %s', async (isEmailed) => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ clientEmailed: isEmailed }));

		await expect(scheduleVisit(fetcher, reference, 'visit-1', {})).resolves.toEqual({ clientEmailed: isEmailed });
	});

	it('clears scheduledAt when given undefined', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await scheduleVisit(fetcher, reference, 'visit-1', {});

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits/visit-1/schedule`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ was: {} })
		});
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(scheduleVisit(fetcher, reference, 'visit-1', { scheduledAt: '2027-03-15T14:30:00Z' })).rejects.toThrow('nope');
	});
});

describe('a Visit write the BFF answers with a 409', () => {
	const overlaps = [{ staffId: 'staff-7', staffName: 'Priya Raman', scheduledAt: '2027-03-15T14:00:00Z' }];
	const writes = [
		['createVisit', (fetcher: Fetcher) => createVisit(fetcher, reference, { allowOverlap: true })],
		['scheduleVisit', (fetcher: Fetcher) => scheduleVisit(fetcher, reference, 'visit-1', { allowOverlap: true })],
		['reassignVisit', (fetcher: Fetcher) => reassignVisit(fetcher, reference, 'visit-1', { staffId: 'staff-7', allowOverlap: true })]
	] as const;

	it.each(writes)('%s hands back the Visits it would overlap', async (_name, write) => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ code: 'VISIT_OVERLAP', message: 'Priya Raman already has a Visit then', overlaps }, 409));

		await expect(write(fetcher)).rejects.toMatchObject({ name: 'VisitOverlapError', overlaps });
		expect(sentJson(fetcher.mock.calls[0]?.[1] as RequestInit)).toMatchObject({ allowOverlap: true });
	});

	it.each(writes)('%s keeps the code of any other conflict', async (_name, write) => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ code: 'VISIT_REQUEST_NOT_WAITING', message: 'Already answered' }, 409));

		await expect(write(fetcher)).rejects.toMatchObject({ name: 'RefusalError', code: 'VISIT_REQUEST_NOT_WAITING', status: 409, message: 'Already answered' });
	});
});

describe('saveVisitNotes', () => {
	it('patches the Visit with its new notes', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await saveVisitNotes(fetcher, reference, 'visit-1', 'Client seemed anxious about the birth plan.');

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits/visit-1/notes`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ notes: 'Client seemed anxious about the birth plan.', was: {} })
		});
	});

	it('clears notes to the empty string', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await saveVisitNotes(fetcher, reference, 'visit-1', '', { notes: 'Slept well.' });

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits/visit-1/notes`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ notes: '', was: { notes: 'Slept well.' } })
		});
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(saveVisitNotes(fetcher, reference, 'visit-1', 'text')).rejects.toThrow('nope');
	});
});

describe('saveVisitTiming', () => {
	it('patches only the fields it is given, sending a cleared one as null', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await saveVisitTiming(fetcher, reference, 'visit-1', { durationMinutes: 45, clear: ['startedAt'] });

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits/visit-1/timing`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: '{"durationMinutes":45,"startedAt":null,"was":{}}'
		});
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(saveVisitTiming(fetcher, reference, 'visit-1', { durationMinutes: 5 })).rejects.toThrow('nope');
	});
});

describe('saveVisitType', () => {
	it('puts the type', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await saveVisitType(fetcher, reference, 'visit-1', 'birth');

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits/visit-1/type`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: '{"type":"birth","was":{}}'
		});
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(saveVisitType(fetcher, reference, 'visit-1', 'birth')).rejects.toThrow('nope');
	});
});

describe('saveVisitPlace', () => {
	it('sends the place', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await saveVisitPlace(fetcher, reference, 'visit-1', 'video_home');

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits/visit-1/place`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: '{"place":"video_home","was":{}}'
		});
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(saveVisitPlace(fetcher, reference, 'visit-1', 'home')).rejects.toThrow('nope');
	});
});

describe('visitPlaceLabel', () => {
	it('names each place once, and prints one it has not met as stored', () => {
		expect(new Set(visitPlaces.map((place) => place.label)).size).toBe(10);
		expect(visitPlaceLabel('phone_away')).toBe('Phone, with the Client away from home');
		expect(visitPlaceLabel('something-new')).toBe('something-new');
	});
});

const at = (value: string) => `at ${value}`;

describe('visitTimingText', () => {
	it.each([
		[{}, undefined],
		[{ durationMinutes: 1 }, '1 minute'],
		[{ durationMinutes: 600 }, '10 hours'],
		[{ startedAt: 'T' }, 'Started at T'],
		[{ startedAt: 'T', durationMinutes: 45 }, 'Started at T, 45 minutes']
	])('says %j as %s', (visit, expected) => {
		expect(visitTimingText(visit, at)).toBe(expected);
	});
});

describe('reassignVisit', () => {
	it('patches the Visit with the new staffId', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await reassignVisit(fetcher, reference, 'visit-1', { staffId: 'staff-2' });

		expect(fetcher).toHaveBeenCalledWith(`${base}/visits/visit-1`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ staffId: 'staff-2' })
		});
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(reassignVisit(fetcher, reference, 'visit-1', { staffId: 'staff-2' })).rejects.toThrow('nope');
	});

	// #2436: who the BFF emailed about the move, or nobody when it says none.
	it('hands back who was emailed', async () => {
		const notified = vi.fn().mockResolvedValue(jsonResponse({ notifiedStaffIds: ['staff-2', 'staff-1'] }));
		await expect(reassignVisit(notified, reference, 'visit-1', { staffId: 'staff-2' })).resolves.toEqual(['staff-2', 'staff-1']);

		const silent = vi.fn().mockResolvedValue(jsonResponse({ notifiedStaffIds: [] }));
		await expect(reassignVisit(silent, reference, 'visit-1', { staffId: 'staff-2' })).resolves.toEqual([]);
	});
});

describe('sendMessage', () => {
	it('sends a JSON body when there is no attachment', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ messageId: 'm1' }));

		const created = await sendMessage(fetcher, reference, 'hello', undefined);

		expect(fetcher).toHaveBeenCalledWith(`${base}/messages`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ body: 'hello' })
		});
		expect(created).toEqual({ messageId: 'm1' });
	});

	it('sends a multipart form when there is an attachment', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ messageId: 'm2' }));
		const attachment = new File(['x'], 'photo.png', { type: 'image/png' });

		await sendMessage(fetcher, reference, 'see this', attachment);

		const [path, init] = fetcher.mock.calls[0] as [string, RequestInit];
		expect(path).toBe(`${base}/messages`);
		expect(init.method).toBe('POST');
		expect(init.body).toBeInstanceOf(FormData);
		expect((init.body as FormData).get('body')).toBe('see this');
		const sent = (init.body as FormData).get('attachment');
		expect(sent).toBeInstanceOf(File);
		expect([(sent as File).name, (sent as File).type, await (sent as File).text()]).toEqual([attachment.name, attachment.type, 'x']);
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(sendMessage(fetcher, reference, 'hello', undefined)).rejects.toThrow('nope');
	});

	it('throws a refusal that keeps the field the BFF names', async () => {
		const words = 'The selected file must be smaller than 10MB';
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse({ code: 'PAYLOAD_TOO_LARGE', message: words, details: { attachment: words } }, 413));

		await expect(sendMessage(fetcher, reference, '', new File(['x'], 'big.png'))).rejects.toMatchObject({
			message: words,
			details: { attachment: words }
		});
	});
});

describe('downloadAttachment', () => {
	it('returns the attachment as a Blob', async () => {
		const fetcher = vi.fn().mockResolvedValue(blobResponse());

		const blob = await downloadAttachment(fetcher, reference, 'm1');

		expect(fetcher).toHaveBeenCalledWith(`${base}/messages/m1/attachment`);
		expect(blob).toBeInstanceOf(Blob);
	});

	it('throws a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(downloadAttachment(fetcher, reference, 'm1')).rejects.toThrow('nope');
	});
});

describe('recordBirthOutcome', () => {
	it('puts the outcome and the date, with no idempotency key', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse({ birthOutcome: 'loss', pregnancyEndedOn: '2026-08-14' }));

		const result = await recordBirthOutcome(fetcher, reference, {
			birthOutcome: 'loss',
			pregnancyEndedOn: '2026-08-14'
		});

		expect(fetcher).toHaveBeenCalledWith(`${base}/birth-outcome`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ birthOutcome: 'loss', pregnancyEndedOn: '2026-08-14' })
		});
		expect(result).toEqual({
			kind: 'recorded',
			facts: { birthOutcome: 'loss', pregnancyEndedOn: '2026-08-14' }
		});
	});

	it('reads a cleared pair as nothing recorded, so the page stops reading it as recorded', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ engagementId: 'engagement-1' }));

		const result = await recordBirthOutcome(fetcher, reference, {
			// eslint-disable-next-line unicorn/no-null -- the wire value for a clear.
			birthOutcome: null,
			correction: true
		});

		expect(result).toEqual({ kind: 'recorded', facts: {} });
	});

	it('reads BIRTH_OUTCOME_FROZEN as the press-through, not as an error', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse(
				{
					code: 'BIRTH_OUTCOME_FROZEN',
					message: 'This care already has a birth outcome. Only an Owner can correct it.'
				},
				409
			)
		);

		const result = await recordBirthOutcome(fetcher, reference, { birthOutcome: 'loss' });

		expect(result).toEqual({
			kind: 'confirmable',
			message: 'This care already has a birth outcome. Only an Owner can correct it.'
		});
	});

	it('reads the endpoint other 409 as a refusal to fix, not a press-through', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(
				jsonResponse({ message: 'This care has no birth outcome to correct' }, 409)
			);

		const result = await recordBirthOutcome(fetcher, reference, {
			birthOutcome: 'loss',
			correction: true
		});

		expect(result).toEqual({
			kind: 'errors',
			errors: [{ message: 'This care has no birth outcome to correct' }]
		});
	});
});

describe('recordBirthOutcome who recorded it', () => {
	it('carries who recorded the held pair, and when', async () => {
		const fetcher = vi.fn().mockResolvedValue(
			jsonResponse({
				birthOutcome: 'loss',
				pregnancyEndedOn: '2026-08-14',
				birthOutcomeRecordedBy: 'Priya Raman',
				birthOutcomeRecordedAt: '2026-08-15T14:00:00Z'
			})
		);

		const result = await recordBirthOutcome(fetcher, reference, { birthOutcome: 'loss' });

		expect(result).toEqual({
			kind: 'recorded',
			facts: {
				birthOutcome: 'loss',
				pregnancyEndedOn: '2026-08-14',
				birthOutcomeRecordedBy: 'Priya Raman',
				birthOutcomeRecordedAt: '2026-08-15T14:00:00Z'
			}
		});
	});
});

describe('birthOutcomeEffects', () => {
	it('says only what is true for a live birth on a birth Engagement', () => {
		expect(birthOutcomeEffects('live_birth', 'birth')).toEqual([
			'On call has ended.',
			'A new Birth Plan is no longer offered.',
			'The due date and weeks along are no longer shown.',
			'The record shows the day the baby was born.'
		]);
	});

	it('closes the Birth Plan to the Client after a loss or an unknown', () => {
		for (const [outcome, onCall] of [
			['loss', 'On call has ended.'],
			['unknown', 'On call stays as it was until care ends.']
		] as const) {
			expect(birthOutcomeEffects(outcome, 'birth')).toEqual([
				onCall,
				'The Birth Plan is closed to the Client, and a new one is no longer offered.',
				'The due date and weeks along are no longer shown.'
			]);
		}
	});

	it('names nothing for a postpartum Engagement but a live birth day', () => {
		expect(birthOutcomeEffects('loss', 'postpartum')).toEqual([]);
		expect(birthOutcomeEffects('live_birth', 'postpartum')).toEqual([
			'The record shows the day the baby was born.'
		]);
	});

	it('closes the Birth Plan to the Client where one of the babies was not born alive', () => {
		expect(birthOutcomeEffects('live_birth', 'birth', { babies: 2, babiesBornAlive: 1 })).toEqual([
			'On call has ended.',
			'The Birth Plan is closed to the Client, and a new one is no longer offered.',
			'The due date and weeks along are no longer shown.',
			'The record shows the day the last baby was born.'
		]);
	});
});

describe('birthOutcomeWords', () => {
	it('says plainly that it is not known how the pregnancy ended, and keeps the other labels', () => {
		expect(birthOutcomeWords('unknown')).toBe('Not known how the pregnancy ended.');
		expect(birthOutcomeWords('loss')).toBe('The pregnancy ended without a living baby');
	});
});

describe('birthOutcomeLabel', () => {
	it('names each stored outcome in ADR-0015 own words', () => {
		expect(birthOutcomeLabel('live_birth')).toBe('The baby was born alive');
		expect(birthOutcomeLabel('loss')).toBe('The pregnancy ended without a living baby');
		expect(birthOutcomeLabel('unknown')).toBe('Not known how the pregnancy ended');
	});

	it.each([
		[{ babies: 2 }, 'Both babies were born alive'],
		[{ babies: 3 }, 'All 3 babies were born alive'],
		[{ babies: 2, babiesBornAlive: 1 }, 'One baby was born alive and one was not'],
		[{ babies: 3, babiesBornAlive: 1 }, '1 of 3 babies was born alive'],
		[{ babies: 3, babiesBornAlive: 2 }, '2 of 3 babies were born alive']
	])('says how many of %o were born alive', (counts, words) => {
		expect(birthOutcomeLabel('live_birth', counts)).toBe(words);
		expect(birthOutcomeWords('live_birth', counts)).toBe(words);
	});

	it('prints an outcome this build has not labeled rather than hiding it', () => {
		expect(birthOutcomeLabel('stillbirth')).toBe('stillbirth');
	});
});

describe('carePhaseWords', () => {
	it.each([
		['intake', 'in intake'],
		['active', 'active'],
		['paused', 'paused']
	])('says %s as %s', (status, expected) => {
		expect(carePhaseWords(status)).toBe(expected);
	});
});

describe('engagementStatusText', () => {
	it.each([
		['intake', 'Intake'],
		['active', 'Active'],
		['completed', 'Completed'],
		['something-new', 'something-new']
	])('labels the %s status as %s', (status, expected) => {
		expect(engagementStatusText(status)).toBe(expected);
	});
});

describe('visitTypeLabel', () => {
	it.each([
		['prenatal', 'Prenatal'],
		['birth', 'Birth'],
		['postpartum', 'Postpartum'],
		['something-new', 'something-new']
	])('labels the %s type as %s', (type, expected) => {
		expect(visitTypeLabel(type)).toBe(expected);
	});
});

describe('yourFeeRows', () => {
	fixToday('2026-12-20');

	it('puts the terms she accepted beside her fee (#2269)', () => {
		expect(yourFeeRows({ amountCents: 45_000, acceptedOn: '2026-10-27', terms: 'Backup for the birth.' }, 'America/New_York')).toEqual([
			{ label: 'Your fee', value: '$450.00', note: 'You accepted the Offer on Oct 27.' },
			{ label: 'Paid', value: 'Not paid yet' },
			{ label: 'Your terms', value: 'Backup for the birth.' }
		]);
	});

	it('draws no Terms row for an Offer that had none', () => {
		expect(yourFeeRows({ amountCents: 45_000, acceptedOn: '2026-10-27' }, 'America/New_York')).toHaveLength(2);
	});

	it('says when and how the fee was paid (#2755)', () => {
		expect(
			yourFeeRows({ amountCents: 45_000, acceptedOn: '2026-10-27', paid: { amountCents: 45_000, method: 'check', paidOn: '2026-12-12' } }, 'America/New_York')[1]
		).toEqual({ label: 'Paid', value: '$450.00 on Dec 12, by check' });
	});
});
