import { resolve } from '$app/paths';
import type { RecordFact } from '$ui/molecules/RecordFacts.types.js';
import { answer, postAct, type Outcome } from './act.ts';
import type {
	MarkView,
	ModelRun,
	QuestionDeletionResult,
	QuestionLine,
	QuestionMark,
	QuestionMarkResult,
	QuestionPage,
	QuestionSummary,
	QuestionView
} from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';
import { ISSUE_TONES, issueLabel, sentAt } from './feedback.ts';

export type { MarkView, QuestionDeletionResult, QuestionLine, QuestionMark, QuestionMarkResult, QuestionPage, QuestionSummary, QuestionView } from './bff.generated.ts';

/**
What `searchRequest` in api/cmd/ops/questions.go takes.
*/
export type QuestionFilter = 'answered' | 'turned_away' | 'fix_this' | 'write_about_this';

export const NOTE_FIELD = 'fix-note';
export const NOTE_MAX = 2000;

const SITE = 'https://doula.cloud';

export const MARK_LABELS: Record<QuestionMark, string> = {
	fix_this: 'Fix this',
	write_about_this: 'Write about this'
};

const KIND_LABELS: Record<NonNullable<QuestionLine['kind']>, string> = {
	product: 'DoulaCloud',
	care: 'Care in pregnancy or birth',
	law: 'What the law means for a person',
	person: 'Needs a person',
	else: 'Something else'
};

// What each filter is called in the address, and what it reads.
const FILTER_OF = new Map<string, QuestionFilter>([
	['answered', 'answered'],
	['turned-away', 'turned_away'],
	['fix-this', 'fix_this'],
	['write-about-this', 'write_about_this']
]);

/**
The address's parameter for the filter.
*/
export const SHOW = 'show';

export const FILTERS = [
	{ value: 'answered', label: 'Answered' },
	{ value: 'turned-away', label: 'Turned away' },
	{ value: 'fix-this', label: `Marked “${MARK_LABELS.fix_this}”` },
	{ value: 'write-about-this', label: `Marked “${MARK_LABELS.write_about_this}”` }
];

/**
What the address's filters read. An address with none, or with none we know, is the whole list.
*/
export function filtersOf(shown: string | undefined): QuestionFilter[] {
	return (shown ?? '').split(',').flatMap((slug) => FILTER_OF.get(slug) ?? []);
}

/**
The address's filters once one is turned on or off, in the order the boxes are drawn.
*/
export function withFilter(shown: string | undefined, slug: string): string {
	const on = new Set((shown ?? '').split(','));
	if (!on.delete(slug)) on.add(slug);
	return FILTERS.map(({ value }) => value).filter((value) => on.has(value)).join(',');
}

export function listHref(shown?: string) {
	const list = resolve('/questions/(browse)');
	return filtersOf(shown).length === 0 ? list : (`${list}?${SHOW}=${shown!}` as const);
}

export function questionHref(questionId: string) {
	return resolve('/questions/(browse)/[questionId]', { questionId });
}

export function kindLabel(kind: QuestionLine['kind']): string {
	return kind ? KIND_LABELS[kind] : 'Not sorted';
}

/**
What became of a question, naming what it was turned away as.
*/
export function outcomeLabel({ outcome, kind }: QuestionLine): string {
	switch (outcome) {
		case 'answered': {
			return 'Answered';
		}
		case 'not_covered': {
			return 'The site doesn’t say';
		}
		case 'turned_away': {
			return `Turned away: ${kindLabel(kind)}`;
		}
		default: {
			return 'Failed';
		}
	}
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6 });
const usdCents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function spentLine({ spentNanoUsd, limitNanoUsd }: Pick<QuestionPage, 'spentNanoUsd' | 'limitNanoUsd'>): string {
	return `${usdCents.format(spentNanoUsd / 1e9)} of ${usdCents.format(limitNanoUsd / 1e9)}`;
}

function modelLine({ model, host, costNanoUsd }: ModelRun): string {
	const cost = costNanoUsd > 0 && costNanoUsd < 1000 ? 'less than $0.000001' : usd.format(costNanoUsd / 1e9);
	return [model, host, cost].filter(Boolean).join(', ');
}

// The question heads the panel with its time and outcome, so the facts hold the rest.
export function questionFacts(question: QuestionView): RecordFact[] {
	const facts: RecordFact[] = [
		{ label: 'Kind', value: kindLabel(question.kind) },
		{ label: 'Asked by', value: question.pressedName ? `Pressing “${question.pressedName}”` : 'Typing' }
	];
	if (question.failure) facts.push({ label: 'Why it failed', value: question.failure.replaceAll('_', ' ') });
	facts.push(
		{ label: 'Sorted by', value: question.sorted ? modelLine(question.sorted) : 'No model' },
		{ label: 'Answered by', value: question.answered ? modelLine(question.answered) : 'No model' },
		{ label: 'Source version', value: question.sourceVersion }
	);
	return facts;
}

/**
A page an answer named, with a link where it is one: the Facts file is not.
*/
export function pageLink(path: string): { label: string; href?: string } {
	return path.startsWith('/') ? { label: path, href: SITE + path } : { label: 'The Facts file' };
}

export function markFacts(mark: MarkView): RecordFact[] {
	const facts: RecordFact[] = [
		{ label: 'Marked by', value: mark.markedBy },
		{ label: 'Marked', value: sentAt(mark.markedAt) }
	];
	if (mark.issue) facts.push({ label: 'GitHub issue', value: issueLabel(mark.issue), href: mark.issue.url, tone: ISSUE_TONES[mark.issue.state] });
	return facts;
}

type Fetch = typeof fetch;

/**
The words go in the body: an address is kept in a log.
*/
export async function searchQuestions(
	filters: QuestionFilter[],
	words: string,
	cursor: string | undefined,
	fetcher: Fetch
): Promise<Outcome<QuestionPage>> {
	const route = 'POST /api/questions/search';
	const [path, init] = routeRequest(route);
	const body = JSON.stringify({ filters, words, cursor });
	return answer(route, await fetcher(path, { ...init, headers: { 'Content-Type': 'application/json' }, body }));
}

export async function readQuestion(questionId: string, fetcher: Fetch = fetch): Promise<Outcome<QuestionView>> {
	const route = 'GET /api/questions/{questionId}';
	return answer(route, await fetcher(...routeRequest(route, { questionId })));
}

export async function sendMark(
	questionId: string,
	change: { mark: QuestionMark; on: boolean; note?: string },
	key: string,
	fetcher: Fetch
): Promise<Outcome<QuestionMarkResult>> {
	const route = 'POST /api/questions/{questionId}/marks';
	return answer(route, await postAct(routeRequest(route, { questionId }), key, change, fetcher), { note: NOTE_FIELD });
}

export async function sendQuestionDeletion(
	questionId: string,
	others: string[],
	key: string,
	fetcher: Fetch = fetch
): Promise<Outcome<QuestionDeletionResult>> {
	const route = 'POST /api/questions/{questionId}/deletion';
	return answer(route, await postAct(routeRequest(route, { questionId }), key, { others }, fetcher));
}

/**
A list row as it reads once its question's marks have changed.
*/
export function withMarks(row: QuestionSummary, question: QuestionView): QuestionSummary {
	return row.id === question.id ? { ...row, marks: question.marks.map(({ mark }) => mark) } : row;
}
