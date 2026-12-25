import type { PressQuestion } from '#lib/askCopy.js';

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

export const HELLO = 'hello@doula.cloud';

export interface AskPageCopy {
	page: Record<'title' | 'description' | 'heading' | 'lead' | 'notice' | 'notice-link' | 'starters' | 'label' | 'button' | 'writing' | 'ready' | 'source', string>;
	lines: Record<'try-again' | 'empty' | 'too-long' | 'limit-hour' | 'limit-day' | 'unavailable' | 'no-script', string>;
	questions: PressQuestion[];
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
	// The page a fixed line names by its title.
	guide?: AnswerPage;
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
		const last = (answer: string): Shown => ({ kind: 'shown', answer, pages: [], isAnswer: false, isLast: true });
		if (body['reason'] === 'hour') return last(lines['limit-hour']);
		if (body['reason'] === 'day') return last(lines['limit-day']);
		return last(lines.unavailable);
	}
	if (status === 422 && isRecord(body['details']) && typeof body['details']['question'] === 'string') {
		return { kind: 'refused', message: body['details']['question'] };
	}
	const { answer, id, outcome } = body;
	const [guide] = pagesIn([body['guide']]);
	if (status !== 200 || outcome === 'busy' || typeof answer !== 'string') return again;
	return {
		kind: 'shown',
		...(typeof id === 'string' && id !== '' && { id }),
		answer,
		pages: pagesIn(body['pages']),
		...(guide && { guide }),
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
