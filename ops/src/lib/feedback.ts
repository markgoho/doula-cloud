import type { RecordFact } from '$ui/molecules/RecordFacts.types.js';
import { refusal, type Outcome } from './act.ts';
import { readJson } from './readJson.js';

type Instant = string;

export type IssueStatus = {
	state: 'opened' | 'pending' | 'retrying' | 'dead_lettered';
	number?: number;
	url?: string;
	attempts: number;
	lastError?: string;
	deadLetterReason?: 'retries_exhausted' | 'own_data';
};

export type FeedbackSummary = {
	id: string;
	kind: string;
	routeId: string;
	sentAt: Instant;
	issue: IssueStatus;
};

export type FeedbackPiece = {
	id: string;
	kind: string;
	text: string;
	pageUrl: string;
	routeId: string;
	appBuild: string;
	screenWidth: number;
	browser: string;
	sentAt: Instant;
	role: string;
	practiceName?: string;
	sender: { kind: 'staff' | 'client'; name: string; email: string };
	issue: IssueStatus;
};

export type FeedbackPage = { items: FeedbackSummary[]; nextCursor?: string; hasMore: boolean };

export type FeedbackList = 'all' | 'unopened';

const KIND_LABELS: Record<string, string> = {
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

export function kindLabel(kind: string): string {
	return KIND_LABELS[kind] ?? kind;
}

// What a list row or a panel's header says about the issue, where it asks the operator to look: an issue that opened needs nothing.
export function issueBadge(issue: IssueStatus): { label: string; variant: 'neutral' | 'warning' | 'error' } | undefined {
	switch (issue.state) {
		case 'opened': {
			return undefined;
		}
		case 'pending': {
			return { label: 'Waiting to open', variant: 'neutral' };
		}
		case 'retrying': {
			return { label: 'Not opened yet', variant: 'warning' };
		}
		case 'dead_lettered': {
			return { label: 'Not opened', variant: 'error' };
		}
	}
}

function sender({ sender: from }: FeedbackPiece): string {
	if (from.kind === 'client') return from.name ? `${from.name}, a Client` : 'A Client with no name on record';
	return from.name || 'No name on record';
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

// The kind and the sent time head the panel, so the facts hold the rest.
export function pieceFacts(piece: FeedbackPiece): RecordFact[] {
	const facts: RecordFact[] = [
		{ label: 'Sender', avatar: piece.sender.name ? { name: piece.sender.name } : undefined, value: sender(piece) },
		{ label: 'Email address', icon: 'envelope-simple', value: piece.sender.email || 'No address on record' },
		{ label: 'Role', value: role(piece) },
		{ label: 'Practice', value: piece.practiceName ?? 'None: sent from a screen outside any Practice' },
		{
			label: 'GitHub issue',
			value: issueLabel(piece.issue),
			href: piece.issue.url,
			tone: ISSUE_TONES[piece.issue.state]
		}
	];
	if (piece.issue.lastError) facts.push({ label: 'Last error', value: piece.issue.lastError });
	facts.push(
		{ label: 'Page', value: piece.pageUrl },
		{ label: 'Route', value: piece.routeId },
		{ label: 'App build', value: piece.appBuild },
		{ label: 'Screen width', value: `${piece.screenWidth}px` },
		{ label: 'Browser', value: piece.browser }
	);
	return facts;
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
	const response = await fetcher(search ? `/api/feedback?${search}` : '/api/feedback', { credentials: 'include' });
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response);
}

export async function readFeedbackPiece(id: string, fetcher: typeof fetch = fetch): Promise<Outcome<FeedbackPiece>> {
	const response = await fetcher(`/api/feedback/${encodeURIComponent(id)}`, { credentials: 'include' });
	if (response.ok) return { kind: 'ok', value: await readJson(response) };
	return refusal(response);
}
