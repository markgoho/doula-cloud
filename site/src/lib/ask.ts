import type { PressQuestion, SavedAnswer } from '#lib/askCopy.js';

/**
 * What /ask does with an answer from the BFF (#4578), and the words it draws
 * itself, which docs/copy/ask-page.md holds.
 */
export const ASK_ENDPOINT = '/api/public/questions';

// Counted as code points, as the BFF counts them.
export const MAX_QUESTION = 500;
// The count is drawn only this close to the limit, so an empty box sets no
// target.
export const COUNT_WITHIN = 100;
// How many earlier questions the BFF reads.
export const EARLIER = 3;

// The other pages' questions that /ask lists after its own three.
const ALSO_LISTED = ['twins', 'book-visit', 'client-side'];

export function listedQuestions(questions: PressQuestion[]): PressQuestion[] {
	return [
		...questions.filter(({ page }) => page === '/ask'),
		...ALSO_LISTED.flatMap((name) => questions.find((question) => question.name === name) ?? [])
	];
}

// The questions on a page that doesn't have three of its own in the copy
// document, by where its path starts. The first that fits is used.
const WAYS_IN: [start: string, names: string[]][] = [
	['/compare/spreadsheets', ['honeybook-year', 'data-out', 'client-side']],
	['/contractor-doulas', ['contractor-sees', 'honeybook-team', 'cost']],
	['/tools/contractor-doula-pay', ['contractor-sees', 'honeybook-team', 'cost']],
	['/doula-medicaid-billing', ['bill-medicaid', 'cost', 'data-out']],
	['/doula-reimbursement', ['bill-medicaid', 'cost', 'client-side']],
	['/tools/medicaid-doula-fees', ['bill-medicaid', 'cost', 'client-side']],
	['/doula-legislation', ['cost', 'client-side', 'quiet-month']],
	['/how-many-doulas', ['cost', 'client-side', 'quiet-month']],
	['/doula-on-call-schedule', ['share-on-call', 'honeybook-backup', 'honeybook-team']],
	['/pay-per-birth', ['quiet-month', 'twins', 'refund']],
	['/postpartum-doula-hours', ['postpartum-only', 'client-side', 'data-out']]
];
const ANY_PAGE = ['cost', 'client-side', 'data-out'];

export function waysInQuestions(path: string, questions: PressQuestion[]): PressQuestion[] {
	const own = questions.filter(({ page }) => page === path);
	if (own.length === 3) return own;
	const names = WAYS_IN.find(([start]) => path.startsWith(start))?.[1] ?? ANY_PAGE;
	return names.flatMap((name) => questions.find((question) => question.name === name) ?? []);
}

const bare = (question: string) => question.toLowerCase().replaceAll(/[^a-z\d]+/g, ' ').trim();

/**
 * The listed question that is these words, whatever their capitals and marks.
 */
export function sameQuestion(typed: string, questions: PressQuestion[]): PressQuestion | undefined {
	return questions.find(({ question }) => bare(question) === bare(typed));
}

/**
 * The saved answer to a question to press, in the shape the BFF's own come in.
 */
export function savedReply(pressed: PressQuestion | undefined, saved: SavedAnswer[]): Shown | undefined {
	const found = saved.find(({ question }) => question === pressed?.question);
	return found && { kind: 'shown', answer: found.answer, pages: found.pages, guides: [], isAnswer: true, isLast: false };
}

// Words that say nothing about which question is meant.
const COMMON = new Set(['about', 'does', 'from', 'have', 'more', 'than', 'that', 'this', 'what', 'when', 'will', 'with', 'your', 'doulacloud']);

/**
 * The listed questions that share a telling word with what is typed.
 */
export function questionsLike(typed: string, questions: PressQuestion[]): PressQuestion[] {
	const words = typed.toLowerCase().split(/[^a-z]+/).filter((word) => word.length >= 4 && !COMMON.has(word));
	return questions.filter(({ question }) => words.some((word) => question.toLowerCase().includes(word)));
}

export const HELLO = 'hello@doula.cloud';

export interface AskPageCopy {
	page: Record<'title' | 'description' | 'heading' | 'lead' | 'notice' | 'notice-link' | 'starters' | 'label' | 'button' | 'writing' | 'ready' | 'source' | 'more' | 'asked' | 'key-enter' | 'key-down' | 'key-down-name' | 'key-escape', string>;
	lines: Record<'try-again' | 'empty' | 'too-long' | 'limit-hour' | 'limit-day' | 'unavailable' | 'no-script', string>;
	questions: PressQuestion[];
	// The answers to them, which need no model and no wait.
	saved: SavedAnswer[];
}

export interface AnswerPage {
	path: string;
	title: string;
}

export interface Shown {
	kind: 'shown';
	// Absent on a question the page can't lean a follow-up on.
	id?: string;
	answer: string;
	pages: AnswerPage[];
	// The pages the fixed lines name by their titles.
	guides: AnswerPage[];
	// Written by a model, from the pages. The rest are fixed lines.
	isAnswer: boolean;
	// The box goes away: nothing more can be asked.
	isLast: boolean;
}

// The words stay in the box, with this beside it.
export interface Refused {
	kind: 'refused';
	message: string;
}

export function lengthOf(question: string): number {
	return [...question].length;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function pagesIn(value: unknown): AnswerPage[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((page: unknown) =>
		isRecord(page) && typeof page['path'] === 'string' && typeof page['title'] === 'string'
			? [{ path: page['path'], title: page['title'] }]
			: []
	);
}

export function replyOf(status: number, body: unknown, lines: AskPageCopy['lines']): Shown | Refused {
	const again: Refused = { kind: 'refused', message: lines['try-again'] };
	if (!isRecord(body)) return again;
	if (status === 429) {
		const last = (answer: string): Shown => ({ kind: 'shown', answer, pages: [], guides: [], isAnswer: false, isLast: true });
		if (body['reason'] === 'hour') return last(lines['limit-hour']);
		if (body['reason'] === 'day') return last(lines['limit-day']);
		return last(lines.unavailable);
	}
	if (status === 422 && isRecord(body['details']) && typeof body['details']['question'] === 'string') {
		return { kind: 'refused', message: body['details']['question'] };
	}
	const { answer, id, outcome } = body;
	if (status !== 200 || outcome === 'busy' || typeof answer !== 'string') return again;
	return {
		kind: 'shown',
		...(typeof id === 'string' && id !== '' && { id }),
		answer,
		pages: pagesIn(body['pages']),
		guides: pagesIn(body['guides']),
		isAnswer: outcome === 'answered',
		isLast: outcome === 'unavailable'
	};
}

export interface Piece {
	text: string;
	href?: string;
}

/**
 * One paragraph in pieces, so that the address and a named page are links.
 * The rest is plain text, whatever a model wrote.
 */
export function piecesOf(paragraph: string, pages: AnswerPage[]): Piece[] {
	const links = new Map([[HELLO, `mailto:${HELLO}`], ...pages.map((page): [string, string] => [page.title, page.path])]);
	let pieces: Piece[] = [{ text: paragraph }];
	for (const [words, href] of links) {
		pieces = pieces.flatMap((piece) => {
			if (piece.href !== undefined) return [piece];
			return piece.text.split(words).flatMap((text, index) => (index === 0 ? [{ text }] : [{ text: words, href }, { text }]));
		});
	}
	return pieces.filter((piece) => piece.text !== '');
}
