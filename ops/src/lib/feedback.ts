
import { resolve } from '$app/paths';
import { answer, type Outcome } from './act.ts';
import type { FeedbackKind, FeedbackPage, FeedbackPiece, FeedbackSummary, IssueStatus } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';
import type { FactGroup } from './factGroup.ts';
import { SHOW } from './listAddress.ts';

type Instant = string;

export type { FeedbackPage, FeedbackPiece, FeedbackSummary, IssueStatus } from './bff.generated.ts';

export type FeedbackList = 'all' | 'unopened';

const KIND_LABELS: Record<FeedbackKind, string> = {
	not_working: 'Something is not working',
	idea_or_request: 'An idea or a request',
	something_else: 'Something else'
};

const ROLE_LABELS: Record<string, string> = { owner: 'Owner', admin: 'Admin', doula: 'Doula' };

export function sentAt(instant: Instant): string {
	const at = new Date(instant);
	const zone = { timeZone: 'America/New_York' } as const;
	const date = at.toLocaleDateString('en-US', { ...zone, month: 'long', day: 'numeric', year: 'numeric' });
	const time = at.toLocaleTimeString('en-US', { ...zone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
	return `${date} at ${time}`;
}

export function issueLabel(issue: IssueStatus): string {
	switch (issue.state) {
		case 'opened': {
			return `Issue #${issue.number}`;
		}
		case 'pending': {
			return 'Waiting to open';
		}
		case 'retrying': {
			return `Not opened yet: ${issue.attempts} ${issue.attempts === 1 ? 'attempt' : 'attempts'} failed`;
		}
		case 'dead_lettered': {
			return issue.deadLetterReason === 'own_data'
				? 'Not opened: GitHub refused what this piece would send, and nothing will try again'
				: `Not opened: all ${issue.attempts} attempts failed, and nothing will try again`;
		}
	}
}

export function kindLabel(kind: FeedbackKind): string {
	return KIND_LABELS[kind];
}

// What a list row or an opened piece's heading says about the issue, where it asks the operator to look: an issue that opened needs nothing.
export function issueBadge(issue: IssueStatus): { label: string; variant: 'neutral' | 'warning' | 'error' } | undefined {
	switch (issue.state) {
		case 'opened': {
			return undefined;
		}
		case 'pending': {
			return { label: 'No GitHub issue yet', variant: 'neutral' };
		}
		case 'retrying': {
			return { label: 'No GitHub issue yet', variant: 'warning' };
		}
		case 'dead_lettered': {
			return { label: 'No GitHub issue', variant: 'error' };
		}
	}
}

function role(piece: FeedbackPiece): string {
	if (!piece.role) return 'No role';
	return piece.role
		.split(', ')
		.map((value) => ROLE_LABELS[value] ?? value)
		.join(', ');
}

export const ISSUE_TONES: Record<IssueStatus['state'], 'attention' | 'overdue' | undefined> = {
	opened: undefined,
	pending: undefined,
	retrying: 'attention',
	dead_lettered: 'overdue'
};

const APP_BUILD_SHOWN = 8;

/**
 * The screen a piece was sent from, in words: the last named step of its
 * route. A Practice's own first page has no name in the route, so it is Home.
 */
export function screenName(routeId: string): string {
	const [section, ...rest] = routeId.split('/').filter((step) => step !== '' && !/^[([]/.test(step));
	if (section === undefined) return 'Home';
	const isPortal = section === 'portal';
	const step = rest.at(-1) ?? (section === 'practices' || isPortal ? 'home' : section);
	const name = step.charAt(0).toUpperCase() + step.slice(1).replaceAll('-', ' ');
	return isPortal ? `Client portal, ${name}` : name;
}

/**
What a row says under the kind.
*/
export function pieceRowFacts(piece: FeedbackSummary): string[] {
	const facts = [screenName(piece.routeId), sentAt(piece.sentAt)];
	return piece.issue.state === 'opened' ? [...facts, issueLabel(piece.issue)] : facts;
}

/**
The facts beside a piece's words. The kind and the sent time head the page.
*/
export function pieceGroups(piece: FeedbackPiece): FactGroup[] {
	return [
		{
			heading: 'Follow-up',
			rows: [
				{ label: 'GitHub', value: issueLabel(piece.issue), href: piece.issue.url },
				...(piece.issue.lastError ? [{ label: 'Last error', value: piece.issue.lastError }] : [])
			]
		},
		{
			heading: 'Sent by',
			rows: [
				{ label: 'Name', value: piece.sender.name || 'No name on record' },
				{ label: 'Role', value: role(piece) },
				{
					label: 'Practice',
					value: piece.practiceName ?? 'None',
					href: piece.practiceId && resolve('/practices/(browse)/[practiceId]', { practiceId: piece.practiceId })
				},
				{ label: 'Email', value: piece.sender.email || 'No address on record' }
			]
		},
		{
			heading: 'Sent from',
			rows: [
				{ label: 'Screen', value: screenName(piece.routeId) },
				{ label: 'Address', value: piece.pageUrl },
				{ label: 'Browser', value: piece.browser },
				{ label: 'Window', value: `${piece.screenWidth}px wide` },
				{ label: 'App build', value: piece.appBuild.slice(0, APP_BUILD_SHOWN) }
			]
		}
	];
}

/**
The list an address asks for.
*/
export function feedbackListOf(address: { searchParams: Pick<URLSearchParams, 'get'> }): FeedbackList {
	return address.searchParams.get(SHOW) === 'unopened' ? 'unopened' : 'all';
}

export function feedbackHref(list: FeedbackList) {
	const all = resolve('/feedback');
	return list === 'all' ? all : (`${all}?${SHOW}=${list}` as const);
}

export function pieceHref(feedbackId: string) {
	return resolve('/feedback/[feedbackId]', { feedbackId });
}

export async function readFeedback(
	list: FeedbackList,
	cursor: string | undefined,
	fetcher: typeof fetch = fetch
): Promise<Outcome<FeedbackPage>> {
	const query = new URLSearchParams();
	if (list === 'unopened') query.set('issue', 'unopened');
	if (cursor) query.set('cursor', cursor);
	const search = query.toString();
	const route = 'GET /api/feedback';
	const [path, init] = routeRequest(route);
	return answer(route, await fetcher(search ? `${path}?${search}` : path, init));
}

export async function readFeedbackPiece(feedbackId: string, fetcher: typeof fetch = fetch): Promise<Outcome<FeedbackPiece>> {
	const route = 'GET /api/feedback/{feedbackId}';
	return answer(route, await fetcher(...routeRequest(route, { feedbackId })));
}
