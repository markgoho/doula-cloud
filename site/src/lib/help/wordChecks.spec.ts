import { describe, expect, it } from 'vitest';
import { helpProblems } from './checks.js';
import { madeUpHelp } from './fixture.js';
import { gradeOf, sentencesOf, syllables, wordsOf } from './reading.js';
import type { HelpSection, StruckLine, Words } from './section.js';

const [clients, staff, ...untouched] = madeUpHelp.written as [HelpSection, HelpSection, ...HelpSection[]];
const struck: StruckLine = { text: 'It’s that **easy**.', why: 'Praise.', on: '2027-01-04' };

function saying(words: Words, rest: Partial<HelpSection> = {}): string[] {
	const parts = [{ key: 'roles', heading: 'Roles', words }];
	return helpProblems({ ...madeUpHelp, struckLines: [struck], written: [clients, { ...staff, parts, ...rest }, ...untouched] });
}

const twenty = 'You can see it all here on one page, and you can add one more when you need to.';

describe('a line of Help', () => {
	it.each([
		['She has one.', 'says "she" for a person.'],
		['Send it to them.', undefined],
		['An email is sent to them.', 'says "them" for a person.'],
		['Open the invoice.', 'says "the invoice" with no capital.'],
		['Press Record a payment.', 'uses other words than the app does. Say "Record payment".'],
		['You can log in here.', 'says "log in". Say "sign in".'],
		['Delete your login.', 'says "login". Say "account".'],
		['Staff can add one.', 'has Staff as the one who acts. Say who does it, or "you".'],
		['We keep a copy.', 'says "We". Say what DoulaCloud does, or "you".'],
		['It is one of our own.', 'says "our". Say what DoulaCloud does, or "you".'],
		['I keep a copy.', 'says "I". Only the line with hello@doula.cloud may.'],
		['Each person has one — a role.', 'adds a thought with a dash. Make it two sentences.'],
		['Each person has one – a role.', 'adds a thought with a dash. Make it two sentences.'],
		['Each person has one - a role.', 'adds a thought with a dash. Make it two sentences.'],
		['Each person has one -- a role.', 'adds a thought with a dash. Make it two sentences.'],
		['Write to Rooted Birth.', 'says "Rooted", the repo\'s own Practice name, which no page or picture may show.'],
		['Signed has Mira Castellanos.', 'names the Client after a loss, who is in no picture.'],
		['Write to doula@example.com.', 'says "example.com", a test address, which no page or picture may show.'],
		['Add a test Client.', 'says "test Client", test wording, which no page or picture may show.'],
		["Now it's that easy. Go on.", 'is back word for word, and was struck on 2027-01-04: Praise.']
	])('%s', (line, problem) => {
		expect(saying(line)).toEqual(problem === undefined ? [] : [`staff, run-a-team, ${problem} In: "${line}"`]);
	});

	it('may quote a label with "we" in it, name a range and an on-call day, and use the words of a struck line another way', () => {
		expect(saying(['Press **How we work**.', 'Work 9–5 on your on-call day.', 'It is easy.'])).toEqual([]);
	});

	it('is read wherever it stands: a heading, a group, a text alternative, a note and a short page', () => {
		const line = 'We do.';
		const found = 'says "We". Say what DoulaCloud does, or "you". In: "We do."';
		const part = { key: 'roles', heading: 'Roles', words: 'Each person has one.' };
		const once = [`staff, run-a-team, ${found}`];
		expect(saying('', { parts: [{ ...part, heading: line }] })).toEqual(once);
		expect(saying('', { parts: [{ ...part, group: line }] })).toEqual(once);
		expect(saying('', { parts: [{ ...part, pictures: [{ name: 'card', alt: line }] }] })).toEqual(once);
		expect(saying('', { screens: [{ name: 'card', alt: line }], parts: [part] })).toEqual(once);
		expect(saying('', { parts: [{ ...part, notes: [{ question: 'Who?', answer: line }] }] })).toEqual(once);
		expect(saying('Each person has one.', { notInMenu: line })).toEqual([`staff, contractor, ${found}`]);
		expect(helpProblems({ ...madeUpHelp, firstClientNote: line })).toEqual([`the note on the first Client, ${found}`]);
	});

	it('is named once, with every reader who has it', () => {
		const parts = clients.parts.map((part) => (part.key === 'past' ? { ...part, words: 'We keep them.' } : part));
		expect(helpProblems({ ...madeUpHelp, written: [{ ...clients, parts }, staff, ...untouched] })).toEqual([
			'clients, run-a-team and contractor, says "We". Say what DoulaCloud does, or "you". In: "We keep them."'
		]);
	});
});

describe('a sentence', () => {
	it('has 20 words at most', () => {
		expect(wordsOf(twenty)).toHaveLength(19);
		expect(saying(`Now ${twenty}`)).toEqual([]);
		const long = `So now ${twenty}`;
		expect(saying(`Look. ${long}`)).toEqual([`staff, run-a-team, has a sentence of 21 words, and 20 is the most: "${long}"`]);
	});

	it('can be longer with a written reason, and not with an empty one', () => {
		const text = `So now ${twenty}`;
		expect(saying({ text, longSentence: 'The screen lists all of it in one go.' })).toEqual([]);
		expect(saying({ text, longSentence: ' ' })).toHaveLength(1);
	});

	it('can be any length in a heading', () => {
		expect(saying('', { parts: [{ key: 'roles', heading: `So now ${twenty}`, words: 'Each person has one.' }] })).toEqual([]);
	});
});

describe('the grade of a page', () => {
	const hard = 'Administrative responsibilities necessitate organizational accountability.';
	const easy = 'Each person has one role. You can see it on the card. Press it to look.';

	it('is 6 at most, and no reason lifts it', () => {
		const lines = [hard, ...Array.from({ length: 8 }, (_, index) => `${easy} It is ${index}.`)];
		expect(saying(lines)).toEqual([]);
		const all = lines.map((_, index) => ({ text: `${hard} It is ${index}.`, longSentence: 'It has to stay.' }));
		const [found, ...others] = saying([...all, ...lines]);
		// The short page for the reader without the section is scored with the rest of it.
		expect(others).toEqual([expect.stringMatching(/^staff, contractor, reads at grade \d+\.\d across all its readers/)]);
		expect(found).toMatch(/^staff, run-a-team, reads at grade \d+\.\d, and 6 is the most\. The hardest line: "Administrative/);
	});

	it('is taken across all the readers under 100 words', () => {
		const plainWords = "Staff isn't in your menu. Only an Owner has it, so ask one.";
		const notInMenu = Array.from({ length: 12 }, (_, index) => `${easy} It is ${index}.`);
		expect(saying(hard, { notInMenu })).toEqual([]);
		const [found = '', ...others] = saying(hard, { notInMenu: plainWords });
		expect(others).toEqual([]);
		expect(found).toBe(
			`staff, run-a-team and contractor, reads at grade ${gradeOf([hard, 'See who works here.', plainWords]).toFixed(1)} across all its readers, and 6 is the most. The hardest line: "${hard}"`
		);
	});
});

describe('reading', () => {
	it.each([
		['care', 1],
		['pressed', 1],
		['added', 2],
		['makes', 1],
		['changes', 2],
		['schedule', 2],
		['people', 2],
		['practice', 2],
		['engagement', 3],
		['Client', 2],
		["Client's", 2],
		['paying', 2],
		['created', 3],
		['actual', 3],
		['on-call', 2],
		['2027', 1]
	])('counts the syllables of %s', (word, count) => {
		expect(syllables(word)).toBe(count);
	});

	it('ends a sentence before a capital, and not after "a.m."', () => {
		expect(sentencesOf('Call at 8 a.m. on Friday. Then rest! OK?')).toEqual(['Call at 8 a.m. on Friday.', 'Then rest!', 'OK?']);
	});

	it('gives the Flesch-Kincaid grade, and none to no words', () => {
		expect(gradeOf(['The cat sat on the mat.'])).toBeCloseTo(0.39 * 6 + 11.8 - 15.59);
		expect(gradeOf([])).toBe(0);
	});
});
