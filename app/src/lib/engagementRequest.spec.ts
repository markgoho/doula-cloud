import { describe, expect, it, vi } from 'vitest';
import {
	approveRequest,
	DOULA_RADIOS_MAX,
	doulaOptions,
	doulaSelectOptions,
	initialDoulaAnswer,
	isDoulaSelect,
	kindLabel,
	loadApprovalDetail,
	loadMyRequests,
	loadPendingRequests,
	loadRequestDoulas,
	markMyRequestsSeen,
	myRequestLine,
	refuseRequest,
	requestEngagement,
	withdrawRequest,
	type MyRequest,
	type NewEngagementRequest
} from './engagementRequest.js';
import { jsonResponse as response } from './testResponse.js';

const body: NewEngagementRequest = {
	kind: 'birth',
	dueDate: '2027-03-01',
	note: 'Referred by the hospital',
	doulaStaffId: 'staff-1'
};

describe('requestEngagement', () => {
	it('posts the kind, due date, note and named Doula to the client engagement-requests path', async () => {
		const outcome = { requestId: 'request-1', state: 'pending' };
		const fetcher = vi.fn().mockResolvedValue(response(outcome));

		const result = await requestEngagement(fetcher, 'practice-1', 'client-1', body);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/client-1/engagement-requests', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		});
		expect(result).toEqual({ noCredits: false, outcome });
	});

	it('reports the collapsed approved state and its Engagement id', async () => {
		const outcome = { requestId: 'request-1', state: 'approved', engagementId: 'engagement-1' };
		const fetcher = vi.fn().mockResolvedValue(response(outcome));

		const result = await requestEngagement(fetcher, 'practice-1', 'client-1', body);

		expect(result).toEqual({ noCredits: false, outcome });
	});

	it('carries the second-live-Engagement warning through unchanged', async () => {
		const outcome = { requestId: 'request-1', state: 'pending', warning: 'this client already has live work' };
		const fetcher = vi.fn().mockResolvedValue(response(outcome));

		const result = await requestEngagement(fetcher, 'practice-1', 'client-1', body);

		expect(result).toEqual({ noCredits: false, outcome });
	});

	it('decodes a 402 into a named noCredits outcome rather than throwing', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response('no credits remaining, ask a practice owner or admin to buy more', 402));

		const result = await requestEngagement(fetcher, 'practice-1', 'client-1', body);

		expect(result).toEqual({ noCredits: true });
	});

	it('throws with the response body text on a non-402, non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('client not found', 404));

		await expect(requestEngagement(fetcher, 'practice-1', 'client-1', body)).rejects.toThrow('client not found');
	});

	it('throws on a duplicate-pending-request conflict', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response('a pending request for this client and kind already exists', 409));

		await expect(requestEngagement(fetcher, 'practice-1', 'client-1', body)).rejects.toThrow(
			'a pending request for this client and kind already exists'
		);
	});
});

describe('loadRequestDoulas', () => {
	const doulas = { items: [{ staffId: 'staff-1', name: 'Renata Alvarez' }], callerIsOnlyDoula: true };

	it('reads who this reader may name, from the Practice-scoped path', async () => {
		const fetcher = vi.fn().mockResolvedValue(response(doulas));

		await expect(loadRequestDoulas(fetcher, 'practice-1')).resolves.toEqual(doulas);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagement-request-doulas');
	});

	it('throws with the response body text on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('work reaches her as an offer', 403));

		await expect(loadRequestDoulas(fetcher, 'practice-1')).rejects.toThrow('work reaches her as an offer');
	});
});

describe('doulaOptions', () => {
	const roster = [
		{ staffId: 'staff-1', name: 'Renata Alvarez' },
		{ staffId: 'staff-2', name: 'Amara Okafor' }
	];

	it('marks the person at the form "(you)" and ends on No Doula yet', () => {
		expect(doulaOptions(roster, 'staff-1')).toEqual([
			{ value: 'staff-1', label: 'Renata Alvarez (you)' },
			{ value: 'staff-2', label: 'Amara Okafor' },
			{ value: 'none', label: 'No Doula yet' }
		]);
	});

	it('marks nobody where the person at the form is not in the list', () => {
		expect(doulaOptions(roster, 'staff-9').map((option) => option.label)).toEqual([
			'Renata Alvarez',
			'Amara Okafor',
			'No Doula yet'
		]);
	});

	it('still offers No Doula yet at a Practice with nobody to name', () => {
		expect(doulaOptions([], 'staff-1')).toEqual([{ value: 'none', label: 'No Doula yet' }]);
	});
});

function rosterOf(count: number) {
	return Array.from({ length: count }, (_, index) => ({ staffId: `staff-${index}`, name: `Doula ${index}` }));
}

describe('isDoulaSelect', () => {
	it('keeps radios up to the threshold and turns to a select past it', () => {
		expect(isDoulaSelect(rosterOf(DOULA_RADIOS_MAX))).toBe(false);
		expect(isDoulaSelect(rosterOf(DOULA_RADIOS_MAX + 1))).toBe(true);
	});
});

describe('doulaSelectOptions', () => {
	const roster = [
		{ staffId: 'staff-1', name: 'Renata Alvarez' },
		{ staffId: 'staff-2', name: 'Amara Okafor' },
		{ staffId: 'staff-3', name: 'Beth Lin' }
	];

	it('puts the person at the form, then No Doula yet, before everybody else', () => {
		expect(doulaSelectOptions(roster, 'staff-1').map((option) => option.label)).toEqual([
			'Renata Alvarez (you)',
			'No Doula yet',
			'Amara Okafor',
			'Beth Lin'
		]);
	});

	it('opens on No Doula yet where the person at the form is not in the list', () => {
		expect(doulaSelectOptions(roster, 'staff-9').map((option) => option.value)).toEqual([
			'none',
			'staff-1',
			'staff-2',
			'staff-3'
		]);
	});
});

describe('initialDoulaAnswer', () => {
	it('selects the person at the form where she is the only Doula at the Practice', () => {
		expect(initialDoulaAnswer({ items: [], callerIsOnlyDoula: true }, 'staff-1')).toBe('staff-1');
	});

	it('selects nothing in every other case', () => {
		expect(initialDoulaAnswer({ items: [], callerIsOnlyDoula: false }, 'staff-1')).toBe('');
	});
});

describe('loadApprovalDetail', () => {
	const detail = {
		requestId: 'request-1',
		state: 'pending',
		kind: 'birth',
		dueDate: '2027-03-01',
		requestedBy: 'staff-1',
		requestedByName: 'Ada Doula',
		requestedAt: '2026-08-01T10:00:00Z',
		client: {
			clientId: 'client-1',
			givenName: 'Mara',
			familyName: 'Quinn',
			preferredName: '',
			isNewToPractice: true
		},
		creditCost: 1,
		balance: 3,
		balanceAfter: 2,
		engagements: []
	};

	it('reads one Request from the practice-scoped engagement-requests path', async () => {
		const fetcher = vi.fn().mockResolvedValue(response(detail));

		await expect(loadApprovalDetail(fetcher, 'practice-1', 'request-1')).resolves.toEqual(detail);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagement-requests/request-1');
	});

	it('throws with the response body text when the Request has already been decided', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('that request is no longer pending -- it is approved', 409));

		await expect(loadApprovalDetail(fetcher, 'practice-1', 'request-1')).rejects.toThrow(
			'that request is no longer pending -- it is approved'
		);
	});
});

describe('approveRequest', () => {
	it('posts to the approve path and reports the Engagement created', async () => {
		const outcome = { requestId: 'request-1', engagementId: 'engagement-1', state: 'approved' };
		const fetcher = vi.fn().mockResolvedValue(response(outcome));

		const result = await approveRequest(fetcher, 'practice-1', 'request-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagement-requests/request-1/approve', {
			method: 'POST'
		});
		expect(result).toEqual({ noCredits: false, outcome });
	});

	it('decodes a 402 into a named noCredits outcome rather than throwing', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response('no credits remaining, ask a practice owner or admin to buy more', 402));

		await expect(approveRequest(fetcher, 'practice-1', 'request-1')).resolves.toEqual({ noCredits: true });
	});

	it('throws with the response body text on any other refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('that request is no longer pending', 409));

		await expect(approveRequest(fetcher, 'practice-1', 'request-1')).rejects.toThrow(
			'that request is no longer pending'
		);
	});
});

describe('refuseRequest', () => {
	it('posts the reason to the refuse path', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ requestId: 'request-1', state: 'refused' }));

		await refuseRequest(fetcher, 'practice-1', 'request-1', 'We have no capacity in March');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagement-requests/request-1/refuse', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ reason: 'We have no capacity in March' })
		});
	});

	it('throws with the response body text on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('reason is required', 400));

		await expect(refuseRequest(fetcher, 'practice-1', 'request-1', '')).rejects.toThrow('reason is required');
	});
});

describe('withdrawRequest', () => {
	it('posts to the withdraw path', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ requestId: 'request-1', state: 'withdrawn' }));

		await withdrawRequest(fetcher, 'practice-1', 'request-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagement-requests/request-1/withdraw', {
			method: 'POST'
		});
	});

	it('throws with the response body text on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('only the staff member who made this request may withdraw it', 403));

		await expect(withdrawRequest(fetcher, 'practice-1', 'request-1')).rejects.toThrow(
			'only the staff member who made this request may withdraw it'
		);
	});
});


describe('loadPendingRequests', () => {
	const pendingPage = {
		items: [
			{
				requestId: 'request-1',
				clientId: 'client-1',
				clientName: 'Marguerite Ashworth-Delacroix',
				kind: 'birth',
				dueDate: '2027-03-01',
				requestedByName: 'Tasha Bell',
				requestedAt: '2026-08-01T10:00:00Z'
			}
		],
		hasMore: false
	};

	it('reads the Practice inbox with no cursor on the first page', async () => {
		const fetcher = vi.fn().mockResolvedValue(response(pendingPage));

		await expect(loadPendingRequests(fetcher, 'practice-1')).resolves.toEqual(pendingPage);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagement-requests');
	});

	it('carries a cursor through, encoded, so its base64 padding survives', async () => {
		const fetcher = vi.fn().mockResolvedValue(response(pendingPage));

		await loadPendingRequests(fetcher, 'practice-1', 'MjAyNnxhYmM=');

		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagement-requests?cursor=MjAyNnxhYmM%3D'
		);
	});

	it('throws with the response body text when the reader may not decide Requests', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('forbidden', 403));

		await expect(loadPendingRequests(fetcher, 'practice-1')).rejects.toThrow('forbidden');
	});
});

const myRequest: MyRequest = {
	requestId: 'request-1',
	clientId: 'client-1',
	clientName: 'Priscilla Okoye',
	kind: 'birth',
	state: 'pending',
	requestedAt: '2026-12-08T15:00:00Z',
	isNew: false
};

describe('loadMyRequests', () => {
	it('reads the caller own list', async () => {
		const list = { items: [myRequest], hasMore: false };
		const fetcher = vi.fn().mockResolvedValue(response(list));

		await expect(loadMyRequests(fetcher, 'practice-1')).resolves.toEqual(list);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/my-engagement-requests');
	});

	it('throws on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ message: 'no' }, 403));

		await expect(loadMyRequests(fetcher, 'practice-1')).rejects.toThrow();
	});
});

describe('markMyRequestsSeen', () => {
	it('sends the newest decision that was new', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({}, 204));
		const decided = { ...myRequest, state: 'refused' as const, isNew: true };

		await markMyRequestsSeen(fetcher, 'practice-1', [
			{ ...decided, decidedAt: '2026-12-09T10:00:00Z' },
			{ ...decided, decidedAt: '2026-12-10T10:00:00Z' },
			{ ...decided, decidedAt: '2026-12-11T10:00:00Z', isNew: false },
			myRequest
		]);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/my-engagement-requests/seen', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ through: '2026-12-10T10:00:00Z' })
		});
	});

	it('says nothing when no decision is new', async () => {
		const fetcher = vi.fn();

		await markMyRequestsSeen(fetcher, 'practice-1', [myRequest]);

		expect(fetcher).not.toHaveBeenCalled();
	});
});

describe('myRequestLine', () => {
	it('says a waiting Request is unanswered', () => {
		expect(myRequestLine(myRequest, 'America/New_York')).toBe(
			'Birth work. You asked Dec 8, and nobody has answered yet.'
		);
	});

	it('names who decided and when', () => {
		const line = myRequestLine(
			{ ...myRequest, kind: 'postpartum', state: 'approved', decidedAt: '2026-12-09T15:00:00Z', decidedByName: 'Dee Whitlock' },
			'America/New_York'
		);

		expect(line).toBe('Postpartum work. Dee Whitlock approved it Dec 9.');
	});

	it('falls back to the seat when the decider is gone', () => {
		const line = myRequestLine(
			{ ...myRequest, state: 'refused', decidedAt: '2026-12-09T15:00:00Z', reason: 'Full' },
			'America/New_York'
		);

		expect(line).toBe('Birth work. An Owner or an Admin refused it Dec 9.');
	});
});

describe('kindLabel', () => {
	it.each([
		['birth', 'Birth'],
		['postpartum', 'Postpartum'],
		['something-new', 'something-new']
	])('labels the %s kind as %s', (kind, expected) => {
		expect(kindLabel(kind)).toBe(expected);
	});
});
