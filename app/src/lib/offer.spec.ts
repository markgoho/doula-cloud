import { describe, expect, it, vi } from 'vitest';
import { formatInstantWithClock } from './dates.js';
import {
	clientFactRows,
	createOffer,
	decideDescription,
	answerBy,
	askedLabel,
	bookOffer,
	decideOffer,
	decisionOutcome,
	DECLINE_REASON_MAX,
	declinePreAccountOffer,
	declineReasonError,
	engagementLinkLabel,
	formatFee,
	getsWorkRows,
	heldOffer,
	inboxBadge,
	isLive,
	recordFamilyMet,
	setNewFamilyDay,
	showOffer,
	isOpen,
	loadEngagementOffers,
	answerByLine,
	loadInbox,
	loadInboxGroup,
	loadUnansweredWork,
	loadWaitingOffers,
	loadPreAccountOffer,
	offerStateLabels,
	offerStateVariants,
	withdrawOffer,
	type Offer
} from './offer.js';
import { jsonResponse } from './testResponse.js';
import { sentJson } from '#testing/sentRequests.js';

const offer: Offer = {
	offerId: 'offer-1',
	state: 'offered',
	clientFirstInitial: 'R',
	clientArea: 'North side',
	dueDate: '2027-01-04',
	amountCents: 45_000,
	terms: 'Two prenatal visits.',
	employmentType: 'contractor',
	offeredAt: '2026-08-01T00:00:00Z',
	expiresAt: '2026-08-08T00:00:00Z',
	getsWork: 'first_yes',
	isFamilyPick: false,
	isShown: false
};

describe('loadEngagementOffers', () => {
	it('fetches the engagement offers path and returns the decoded list', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [offer], hasMore: false }));

		const result = await loadEngagementOffers(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/offers');
		expect(result.items).toEqual([offer]);
	});

	it('throws with the response body text when the caller may not read who was asked', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not permitted to read this', 403));

		await expect(loadEngagementOffers(fetcher, 'practice-1', 'eng-1')).rejects.toThrow('not permitted to read this');
	});
});

describe('loadInbox', () => {
	it('fetches the practice offers path and returns her own offers', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [offer], hasMore: false }));

		const result = await loadInbox(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/offers');
		expect(result).toEqual([offer]);
	});
});

describe('loadInboxGroup', () => {
	it('reads one group, and the page after a cursor', async () => {
		const fetcher = vi.fn().mockImplementation(async () => jsonResponse({ items: [offer], hasMore: false }));

		await expect(loadInboxGroup(fetcher, 'practice-1', 'work')).resolves.toEqual({ items: [offer], hasMore: false });
		await loadInboxGroup(fetcher, 'practice-1', 'closed', 'abc');

		expect(fetcher).toHaveBeenNthCalledWith(1, '/api/practices/practice-1/offers?group=work');
		expect(fetcher).toHaveBeenNthCalledWith(2, '/api/practices/practice-1/offers?group=closed&cursor=abc');
	});
});

describe('the Practice reads (#4360)', () => {
	it('reads the Offers waiting and the work with no answer, and the page after a cursor', async () => {
		const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => jsonResponse({ items: [], hasMore: false }));

		await loadWaitingOffers(fetcher, 'practice-1');
		await loadWaitingOffers(fetcher, 'practice-1', 'abc');
		await loadUnansweredWork(fetcher, 'practice-1');
		await loadUnansweredWork(fetcher, 'practice-1', 'def');

		expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
			'/api/practices/practice-1/offers-waiting',
			'/api/practices/practice-1/offers-waiting?cursor=abc',
			'/api/practices/practice-1/no-doula-yet?offered=true',
			'/api/practices/practice-1/no-doula-yet/list'
		]);
		expect(sentJson(fetcher.mock.calls[3]![1])).toEqual({ offered: true, cursor: 'def' });
	});
});

describe('answerByLine', () => {
	it('says the day and time an Offer runs out', () => {
		expect(answerByLine({ expiresAt: '2026-08-08T19:00:00Z' }, 'America/New_York')).toBe('Aug 8, 2026, 3:00pm');
	});

	it("says the last minute of the family's day where that is what ends it", () => {
		const atMidnight = { expiresAt: '2026-08-06T04:00:00Z', familyDecidesBy: '2026-08-05' };

		expect(answerByLine(atMidnight, 'America/New_York')).toBe('Aug 5, 2026, 11:59pm');
	});
});

describe('createOffer', () => {
	it('posts the offer and returns the created id', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse({ offerId: 'offer-1', expiresAt: '2026-08-08T00:00:00Z' }));

		const result = await createOffer(fetcher, 'practice-1', 'eng-1', {
			staffId: 'staff-1',
			amountCents: 45_000,
			clientFirstInitial: 'R',
			clientArea: 'North side',
			dueDate: '2027-01-04'
		});

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/offers', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				staffId: 'staff-1',
				amountCents: 45_000,
				clientFirstInitial: 'R',
				clientArea: 'North side',
				dueDate: '2027-01-04'
			})
		});
		expect(result.offerId).toBe('offer-1');
	});

	it('throws with the refusal text when the fee rule is not met', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse('a fee is required when offering work to a contractor', 400));

		await expect(
			createOffer(fetcher, 'practice-1', 'eng-1', {
				staffId: 'staff-1',
				clientFirstInitial: 'R',
				clientArea: 'North side',
				dueDate: '2027-01-04'
			})
		).rejects.toThrow('a fee is required when offering work to a contractor');
	});
});

describe('decideOffer', () => {
	it('posts to the accept path', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ offerId: 'offer-1', state: 'accepted' }));

		const result = await decideOffer(fetcher, 'practice-1', 'offer-1', 'accept');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/offers/offer-1/accept', { method: 'POST' });
		expect(result.state).toBe('accepted');
	});

	it('posts to the decline path', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ offerId: 'offer-1', state: 'declined' }));

		await decideOffer(fetcher, 'practice-1', 'offer-1', 'decline');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/offers/offer-1/decline', { method: 'POST' });
	});

	it('sends the reason with a decline that has one', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ offerId: 'offer-1', state: 'declined' }));

		await decideOffer(fetcher, 'practice-1', 'offer-1', 'decline', 'I am away that week');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/offers/offer-1/decline', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason: 'I am away that week' })
		});
	});

	it('throws when someone else has already taken the work', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('that offer is no longer open -- it is superseded', 409));

		await expect(decideOffer(fetcher, 'practice-1', 'offer-1', 'accept')).rejects.toThrow('superseded');
	});
});

const href = (engagementId: string) => `/engagements/${engagementId}`;

describe('decisionOutcome', () => {
	const accepted = {
		offerId: 'offer-1',
		state: 'accepted' as const,
		engagementId: 'eng-1',
		engagementKind: 'birth' as const,
		clientName: 'Adaeze Nwosu'
	};

	it('says a birth is hers and links to it', () => {
		expect(decisionOutcome(accepted, 'Rooted', href)).toEqual({
			message: "Offer accepted, Adaeze Nwosu's birth",
			link: { href: '/engagements/eng-1', label: "Open Adaeze Nwosu's birth" }
		});
	});

	it('says postpartum care for a postpartum Engagement', () => {
		expect(decisionOutcome({ ...accepted, engagementKind: 'postpartum' }, 'Rooted', href).message).toBe(
			"Offer accepted, Adaeze Nwosu's postpartum care"
		);
	});

	it('says only that she accepted when the answer names no Engagement', () => {
		expect(decisionOutcome({ offerId: 'offer-1', state: 'accepted' }, 'Rooted', href)).toEqual({
			message: 'Offer accepted'
		});
	});

	it('says where the Practice reads a decline', () => {
		expect(decisionOutcome({ offerId: 'offer-1', state: 'declined' }, 'Rooted', href)).toEqual({
			message: 'Offer declined, visible to Rooted'
		});
	});
});

describe('withdrawOffer', () => {
	it('posts to the withdraw path', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ offerId: 'offer-1', state: 'withdrawn' }));

		const result = await withdrawOffer(fetcher, 'practice-1', 'offer-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/offers/offer-1/withdraw', { method: 'POST' });
		expect(result.state).toBe('withdrawn');
	});
});

describe('loadPreAccountOffer', () => {
	it('posts both credentials in the body', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ ...offer, offerId: 'offer-1' }));

		await loadPreAccountOffer(fetcher, 'offer-1', 'tok en', '123456');

		expect(fetcher).toHaveBeenCalledWith('/api/offers/offer-1/lookup', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ token: 'tok en', code: '123456' })
		});
	});

	it('throws when the code is wrong', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('that code is not right', 403));

		await expect(loadPreAccountOffer(fetcher, 'offer-1', 'token', '000000')).rejects.toThrow(
			'that code is not right'
		);
	});
});

describe('declinePreAccountOffer', () => {
	it('posts both credentials in the body', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ offerId: 'offer-1', state: 'declined' }));

		const result = await declinePreAccountOffer(fetcher, 'offer-1', 'token', '123456');

		expect(fetcher).toHaveBeenCalledWith('/api/offers/offer-1/decline', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'X-Confirmed': 'true' },
			body: JSON.stringify({ token: 'token', code: '123456' })
		});
		expect(result.state).toBe('declined');
	});
});

describe('declinePreAccountOffer with a reason', () => {
	it('sends it beside the credentials', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ offerId: 'offer-1', state: 'declined' }));

		await declinePreAccountOffer(fetcher, 'offer-1', 'token', '123456', 'I am away that week');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/offers/offer-1/decline',
			expect.objectContaining({ body: JSON.stringify({ token: 'token', code: '123456', reason: 'I am away that week' }) })
		);
	});
});

describe('declineReasonError', () => {
	it('counts code points, trimmed, against the limit', () => {
		expect(declineReasonError('')).toBe('');
		expect(declineReasonError(` ${'🌙'.repeat(DECLINE_REASON_MAX)} `)).toBe('');
		expect(declineReasonError('🌙'.repeat(DECLINE_REASON_MAX + 1))).toBe('Use 500 characters or fewer for the reason');
	});
});

const held = (offerId: string, state: Offer['state'], offeredAt: string, targetStaffId = 'staff-1'): Offer => ({
	...offer,
	offerId,
	state,
	offeredAt,
	targetStaffId
});

describe('heldOffer', () => {
	it('is the open Offer over a later declined one', () => {
		const offers = [held('late', 'declined', '2026-08-09T00:00:00Z'), held('open', 'offered', '2026-08-01T00:00:00Z')];

		expect(heldOffer(offers, 'staff-1')?.offerId).toBe('open');
	});

	it('is the latest declined Offer where none is open', () => {
		const offers = [held('early', 'declined', '2026-08-01T00:00:00Z'), held('late', 'declined', '2026-08-09T00:00:00Z')];

		expect(heldOffer(offers, 'staff-1')?.offerId).toBe('late');
	});

	it("is nothing for a lapsed Offer, or another Doula's", () => {
		const offers = [held('gone', 'expired', '2026-08-01T00:00:00Z'), held('hers', 'offered', '2026-08-01T00:00:00Z', 'staff-2')];

		expect(heldOffer(offers, 'staff-1')).toBeUndefined();
	});
});

describe('formatFee', () => {
	it('formats cents as US dollars', () => {
		expect(formatFee(45_000)).toBe('$450.00');
	});

	it('says so when an Offer carries no fee at all', () => {
		expect(formatFee(undefined)).toBe('No fee for this work');
	});
});

describe('isOpen', () => {
	it('is true only while the Offer is still awaiting a decision', () => {
		expect(isOpen({ state: 'offered' })).toBe(true);
		expect(isOpen({ state: 'accepted' })).toBe(false);
		expect(isOpen({ state: 'expired' })).toBe(false);
	});
});

describe('offerStateLabels', () => {
	const states = ['offered', 'available', 'accepted', 'declined', 'withdrawn', 'superseded', 'expired'];

	it('names every state the BFF can return', () => {
		expect(Object.keys(offerStateLabels)).toEqual(states);
	});

	it('gives every one of them a badge variant, so neither screen keeps its own copy', () => {
		expect(Object.keys(offerStateVariants)).toEqual(states);
	});

	it('shows an expired Offer in the neutral badge: red means late or failed, and an Offer that lapsed unanswered is neither', () => {
		expect(offerStateVariants.expired).toBe('neutral');
	});
});

const erased = { ...offer, clientFirstInitial: '', clientArea: '', dueDate: '' };

describe('clientFactRows', () => {
	it('gives the Client, Area and Due date rows', () => {
		expect(clientFactRows(offer)).toEqual([
			{ label: 'Client', value: 'R' },
			{ label: 'Area', value: 'North side' },
			{ label: 'Due date', value: 'Jan 4, 2027' }
		]);
	});

	it('gives none once her Client is erased (#2385)', () => {
		expect(clientFactRows(erased)).toEqual([]);
	});
});

describe('decideDescription', () => {
	const sent = formatInstantWithClock(offer.offeredAt, 'America/New_York');

	it('names the Offer by where, when, and when it was sent', () => {
		expect(decideDescription(offer, 'America/New_York')).toBe(`North side, due Jan 4, 2027, sent ${sent}`);
	});

	it('names it by when it was sent once her Client is erased (#2385, #2389)', () => {
		expect(decideDescription(erased, 'America/New_York')).toBe(`Sent ${sent}`);
	});
});

describe('engagementLinkLabel', () => {
	it('names the birth by its due month (#2269)', () => {
		expect(engagementLinkLabel({ dueMonth: '2027-02' })).toBe('Open the birth due Feb 2027');
	});

	it('says this work when the month was erased', () => {
		expect(engagementLinkLabel({})).toBe('Open this work');
	});
});

describe('work the family picks a Doula for (#4289)', () => {
	const asked = { ...offer, getsWork: 'family_pick' as const, familyDecidesBy: '2026-08-05' };
	const yes = { ...asked, state: 'available' as const, availableOn: '2026-08-02' };

	it.each([
		[yes, 'Available', 'Available, not booked'],
		[{ ...yes, state: 'accepted' as const }, 'Booked', 'Booked'],
		[{ ...yes, state: 'superseded' as const }, 'Not chosen', 'Another Doula booked'],
		[{ ...asked, state: 'superseded' as const }, 'Another Doula booked', 'Another Doula booked'],
		[{ ...yes, state: 'declined' as const }, 'No longer available', 'No longer available'],
		[{ ...asked, state: 'declined' as const }, 'Declined', 'Declined'],
		[asked, 'Awaiting a decision', 'Awaiting a decision'],
		[{ ...offer, state: 'superseded' as const }, 'Taken by someone else', 'Taken by someone else']
	])('words an Offer for Staff and for the Doula', (each, forStaff, forDoula) => {
		expect(askedLabel(each)).toBe(forStaff);
		expect(inboxBadge(each).label).toBe(forDoula);
	});

	it('is live while it is to be answered or answered with a yes', () => {
		expect([asked, yes, { ...yes, state: 'accepted' as const }].map((each) => isLive(each))).toEqual([true, true, false]);
	});

	it("is answered by the family's day where that comes first", () => {
		expect(answerBy(asked, 'America/New_York')).toBe('2026-08-05');
		expect(answerBy({ ...asked, familyDecidesBy: '2026-08-20' }, 'America/New_York')).toBe('2026-08-07');
		expect(answerBy(offer, 'America/New_York')).toBe('2026-08-07');
	});

	it('says who gets the work, and the day only where there is one', () => {
		expect(getsWorkRows(asked)).toEqual([
			{ label: 'Who gets this work', value: 'The Doula the family picks' },
			{ label: 'Family decides by', value: 'Aug 5, 2026' }
		]);
		expect(getsWorkRows(offer)).toEqual([{ label: 'Who gets this work', value: 'First Doula to say yes' }]);
	});

	it('says a yes and a yes taken back as what they are', () => {
		expect(decisionOutcome({ offerId: 'offer-1', state: 'available' }, 'Rooted', href)).toEqual({ message: 'Available, visible to Rooted' });
		expect(decisionOutcome({ offerId: 'offer-1', state: 'declined' }, 'Rooted', href, true)).toEqual({ message: 'No longer available, visible to Rooted' });
	});

	it('sends each act to its own route', async () => {
		const fetcher = vi.fn(async (_path: string, _init?: RequestInit) => jsonResponse({ offerId: 'offer-1', state: 'accepted' }));
		await decideOffer(fetcher, 'practice-1', 'offer-1', 'available');
		await bookOffer(fetcher, 'practice-1', 'offer-1');
		await showOffer(fetcher, 'practice-1', 'offer-1', true);
		await recordFamilyMet(fetcher, 'practice-1', 'offer-1', '2026-08-04');
		await setNewFamilyDay(fetcher, 'practice-1', 'eng-1', '2026-08-20');

		const sent = fetcher.mock.calls.map(([path, init]) => [init?.method, path, init?.body]);
		expect(sent).toEqual([
			['POST', '/api/practices/practice-1/offers/offer-1/available', undefined],
			['POST', '/api/practices/practice-1/offers/offer-1/book', undefined],
			['PUT', '/api/practices/practice-1/offers/offer-1/shown', JSON.stringify({ shown: true })],
			['PUT', '/api/practices/practice-1/offers/offer-1/family-met', JSON.stringify({ familyMetOn: '2026-08-04' })],
			['POST', '/api/practices/practice-1/engagements/eng-1/family-pick/new-day', JSON.stringify({ familyDecidesBy: '2026-08-20' })]
		]);
	});

	it('throws the refusal of an act', async () => {
		const fetcher = vi.fn(async () => jsonResponse({ message: 'This Doula is not available.', code: 'CONFLICT' }, 409));
		await expect(showOffer(fetcher, 'practice-1', 'offer-1', true)).rejects.toThrow('This Doula is not available.');
	});
});
