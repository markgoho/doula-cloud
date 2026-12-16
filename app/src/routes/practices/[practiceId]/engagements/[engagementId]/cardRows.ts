/*
 * What one pane's row in the record's card says, and whether it says
 * anything yet (ADR-0077): "Offers, none open" and "Payer, private pay" are
 * the state of nothing, so they wait behind the card's "More". A row that
 * needs someone, or could not be read, is never quiet.
 */
import type { LineState } from './sectionLines.js';
import type { SectionHeading } from './sectionOrder.js';

export interface CardRowWords {
	value: string;
	isQuiet: boolean;
}

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

const inRow = (heading: SectionHeading, words: string) => (heading === 'Payer' && words !== 'Private pay' ? words : lowerFirst(words));

/**
The states that say nothing yet, by the pane they belong to.
*/
const SAYS_NOTHING: Partial<Record<SectionHeading, readonly string[]>> = {
	Visits: ['None yet', 'None scheduled'],
	Invoices: ['Nothing owed', 'After the Contract is signed'],
	Superbills: ['None yet'],
	Claims: ['None yet'],
	Offers: ['None open'],
	'Doula fees': ['Nothing paid yet'],
	Payer: ['Private pay'],
	'Birth outcome': ['Not recorded']
};

/**
The panes whose value is the fact itself, where the heading would only repeat the icon.
*/
const WORDS_ALONE: ReadonlySet<SectionHeading> = new Set(['Visits', 'Invoices']);

/**
The panes named by their heading alone until there is something to add.
*/
const NAME_ONLY: ReadonlySet<SectionHeading> = new Set(['Birth Plan', 'Care Plan', 'Details']);

const BARE_STATES: ReadonlySet<string> = new Set(['Not started', 'Not needed now', 'Not for postpartum care']);

export function cardRowWords(heading: SectionHeading, state: LineState): CardRowWords {
	if ('pending' in state) return { value: heading, isQuiet: false };
	const words = state.label ?? state.words;
	const isToned = state.tone !== undefined;
	const isQuiet = !isToned && (heading === 'Details' || (SAYS_NOTHING[heading]?.includes(state.words) ?? false));
	if (heading === 'Details') return { value: isToned ? `${heading}, ${lowerFirst(words)}` : heading, isQuiet };
	if (NAME_ONLY.has(heading)) {
		return { value: BARE_STATES.has(state.words) ? heading : `${heading}, ${lowerFirst(words)}`, isQuiet };
	}
	if (!isQuiet && WORDS_ALONE.has(heading)) return { value: words, isQuiet };
	return { value: `${heading}, ${inRow(heading, words)}`, isQuiet };
}
