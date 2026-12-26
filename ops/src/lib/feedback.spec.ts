import { describe, expect, it, vi } from 'vitest';
import {
	feedbackHref,
	feedbackListOf,
	issueBadge,
	issueLabel,
	kindLabel,
	pieceGroups,
	pieceRowFacts,
	readFeedback,
	readFeedbackPiece,
	screenName,
	sentAt,
	type FeedbackPiece,
	type FeedbackSummary
} from './feedback.ts';

function answering(status: number, body?: unknown) {
	return vi.fn<typeof fetch>(
		async () => new Response(body === undefined ? undefined : JSON.stringify(body), { status })
	);
}

const deadLettered: FeedbackSummary = {
	id: 'f-1',
	kind: 'not_working',
	routeId: '/portal/[clientId]',
	sentAt: '2026-09-20T15:30:00Z',
	issue: { state: 'dead_lettered', attempts: 8, lastError: '401 Bad credentials', deadLetterReason: 'retries_exhausted' }
};

const piece: FeedbackPiece = {
	id: 'f-2',
	kind: 'idea_or_request',
	text: 'Line one.\nLine two.',
	pageUrl: '/practices/x/invoices',
	routeId: '/practices/[practiceId]/invoices',
	appBuild: 'abc1234567',
	screenWidth: 1280,
	browser: 'Firefox 131',
	sentAt: '2026-09-20T14:30:00Z',
	role: 'owner, doula',
	practiceId: 'p-1',
	practiceName: 'Rooted Birth Collective',
	sender: { kind: 'staff', name: 'Renata Alvarez', email: 'renata@example.com' },
	issue: { state: 'opened', number: 17, url: 'https://github.com/acme/feedback/issues/17', attempts: 0 }
};

describe('sentAt', () => {
	it('states the instant to the minute in New York', () => {
		expect(sentAt('2026-09-20T15:30:00Z')).toBe('September 20, 2026 at 11:30 AM EDT');
	});
});

describe('issueLabel', () => {
	it('says what became of the issue in one line', () => {
		expect(issueLabel({ state: 'opened', number: 17, attempts: 0 })).toBe('Issue #17');
		expect(issueLabel({ state: 'pending', attempts: 0 })).toBe('Waiting to open');
		expect(issueLabel({ state: 'retrying', attempts: 1 })).toBe('Not opened yet: 1 attempt failed');
		expect(issueLabel({ state: 'retrying', attempts: 2 })).toBe('Not opened yet: 2 attempts failed');
		expect(issueLabel(deadLettered.issue)).toBe('Not opened: all 8 attempts failed, and nothing will try again');
		expect(issueLabel({ state: 'dead_lettered', attempts: 1, deadLetterReason: 'own_data' })).toBe(
			'Not opened: GitHub refused what this piece would send, and nothing will try again'
		);
	});
});

describe('issueBadge', () => {
	it('says nothing of an issue that opened and flags one that has not', () => {
		expect(issueBadge({ state: 'opened', number: 17, attempts: 0 })).toBeUndefined();
		expect(issueBadge({ state: 'pending', attempts: 0 })).toEqual({ label: 'No GitHub issue yet', variant: 'neutral' });
		expect(issueBadge({ state: 'retrying', attempts: 2 })).toEqual({ label: 'No GitHub issue yet', variant: 'warning' });
		expect(issueBadge(deadLettered.issue)).toEqual({ label: 'No GitHub issue', variant: 'error' });
	});
});

describe('kindLabel', () => {
	it('names each kind', () => {
		expect(kindLabel('not_working')).toBe('Something is not working');
		expect(kindLabel('idea_or_request')).toBe('An idea or a request');
		expect(kindLabel('something_else')).toBe('Something else');
	});
});

describe('screenName', () => {
	it.each([
		['/practices/[practiceId]/invoices', 'Invoices'],
		['/practices/[practiceId]/engagements/[engagementId]/void-contract', 'Void contract'],
		['/practices/[practiceId]', 'Home'],
		['/practices', 'Home'],
		['/(person)/account', 'Account'],
		['/', 'Home'],
		['/portal/[clientId]', 'Client portal, Home'],
		['/portal/[clientId]/invoices', 'Client portal, Invoices']
	])('says %s as %s', (routeId, name) => {
		expect(screenName(routeId)).toBe(name);
	});
});

describe('pieceRowFacts', () => {
	it('says the screen and the time, and the issue once there is one', () => {
		expect(pieceRowFacts(piece)).toEqual(['Invoices', 'September 20, 2026 at 10:30 AM EDT', 'Issue #17']);
		expect(pieceRowFacts(deadLettered)).toEqual(['Client portal, Home', 'September 20, 2026 at 11:30 AM EDT']);
	});
});

describe('pieceGroups', () => {
	it('states the issue, the sender and where it was sent from', () => {
		expect(pieceGroups(piece)).toEqual([
			{ heading: 'Follow-up', rows: [{ label: 'GitHub', value: 'Issue #17', href: 'https://github.com/acme/feedback/issues/17' }] },
			{
				heading: 'Sent by',
				rows: [
					{ label: 'Name', value: 'Renata Alvarez' },
					{ label: 'Role', value: 'Owner, Doula' },
					{ label: 'Practice', value: 'Rooted Birth Collective', href: '/practices/p-1' },
					{ label: 'Email', value: 'renata@example.com' }
				]
			},
			{
				heading: 'Sent from',
				rows: [
					{ label: 'Screen', value: 'Invoices' },
					{ label: 'Address', value: '/practices/x/invoices' },
					{ label: 'Browser', value: 'Firefox 131' },
					{ label: 'Window', value: '1280px wide' },
					{ label: 'App build', value: 'abc12345' }
				]
			}
		]);
	});

	it('says so where a field holds nothing', () => {
		const [, sentBy] = pieceGroups({
			...piece,
			role: '',
			practiceId: undefined,
			practiceName: undefined,
			sender: { kind: 'client', name: '', email: '' }
		});
		expect(sentBy?.rows).toEqual([
			{ label: 'Name', value: 'No name on record' },
			{ label: 'Role', value: 'No role' },
			{ label: 'Practice', value: 'None', href: undefined },
			{ label: 'Email', value: 'No address on record' }
		]);
	});

	it('gives the reason under an issue that failed', () => {
		expect(pieceGroups({ ...piece, issue: deadLettered.issue })[0]?.rows).toEqual([
			{ label: 'GitHub', value: 'Not opened: all 8 attempts failed, and nothing will try again', href: undefined },
			{ label: 'Last error', value: '401 Bad credentials' }
		]);
	});
});

describe('the list in the address', () => {
	it('reads and writes it', () => {
		expect(feedbackListOf(new URL('https://ops.doula.cloud/feedback'))).toBe('all');
		expect(feedbackListOf(new URL('https://ops.doula.cloud/feedback?show=unopened'))).toBe('unopened');
		expect(feedbackHref('all')).toBe('/feedback');
		expect(feedbackHref('unopened')).toBe('/feedback?show=unopened');
	});
});

describe('readFeedback', () => {
	it('reads a page of every piece, or of the unopened ones, after a cursor', async () => {
		const fetcher = answering(200, { items: [deadLettered], hasMore: false });

		expect(await readFeedback('all', undefined, fetcher)).toEqual({
			kind: 'ok',
			value: { items: [deadLettered], hasMore: false }
		});
		await readFeedback('unopened', 'c/1', fetcher);

		expect(fetcher).toHaveBeenNthCalledWith(1, '/api/feedback', { credentials: 'include' });
		expect(fetcher).toHaveBeenNthCalledWith(2, '/api/feedback?issue=unopened&cursor=c%2F1', { credentials: 'include' });
	});

	it('reads a later page of every piece', async () => {
		const fetcher = answering(200, { items: [], hasMore: false });
		await readFeedback('all', 'c1', fetcher);
		expect(fetcher).toHaveBeenCalledWith('/api/feedback?cursor=c1', { credentials: 'include' });
	});

	it('is signed out on a 401', async () => {
		expect(await readFeedback('all', undefined, answering(401, {}))).toEqual({ kind: 'signed-out' });
	});
});

describe('readFeedbackPiece', () => {
	it('reads one piece', async () => {
		const fetcher = answering(200, piece);
		expect(await readFeedbackPiece('f-2', fetcher)).toEqual({ kind: 'ok', value: piece });
		expect(fetcher).toHaveBeenCalledWith('/api/feedback/f-2', { credentials: 'include' });
	});

	it('passes on the refusal of a piece that is gone', async () => {
		const message = 'There is no piece of Feedback at this address.';
		expect(await readFeedbackPiece('gone', answering(404, { code: 'NOT_FOUND', message }))).toEqual({
			kind: 'refused',
			errors: [{ message }]
		});
	});
});
