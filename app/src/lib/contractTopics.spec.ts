import { describe, expect, it } from 'vitest';
import { blanksIn, readTerms, termsProblems } from './contractProse.js';
import { careSold, draftTerms, exampleAnswers, TOPICS, topicsFor, topicText, type CareSold } from './contractTopics.js';

const topic = (title: string) => TOPICS.find((each) => each.title === title)!;
const usual = (care: CareSold) => topicsFor(care).filter(({ isUsual }) => isUsual);

describe('the topics a Contract can cover', () => {
	it('ask for every blank in their words, and for nothing else', () => {
		for (const each of TOPICS) {
			const asked = (each.asks ?? []).map(({ blank }) => blank);
			const answered = topicText(each, exampleAnswers(each));
			expect(blanksIn(each.text).map(({ text }) => text)).toEqual(asked);
			expect(blanksIn(answered)).toEqual([]);
		}
	});

	it('keep a blank nobody answered, and trim an answer', () => {
		expect(topicText(topic('Paying'), { '[retainer]': ' $400 ' })).toContain('$400 is due when you sign\n• The rest is due by [due weeks] weeks');
	});
});

describe('topicsFor', () => {
	it.each<CareSold>(['birth', 'postpartum', 'both'])('offers each topic once where the Practice sells %s', (care) => {
		const topics = topicsFor(care);

		expect(new Set(topics.map(({ key }) => key)).size).toBe(topics.length);
		expect(new Set(topics.map(({ title }) => title)).size).toBe(topics.length);
	});

	it('speaks of no birth, prenatal visit or week of pregnancy where only postpartum care is sold', () => {
		const words = JSON.stringify(topicsFor('postpartum'));

		expect(words).not.toMatch(/prenatal|birth|pregnan|on call|weeks/i);
		expect(topicsFor('postpartum').map(({ title }) => title)).toEqual(expect.arrayContaining(['Shifts', 'Changing a shift', 'Hours not used', 'If your baby comes early or late', 'If someone is sick']));
	});

	it('speaks of no shift where only births are sold', () => {
		expect(JSON.stringify(topicsFor('birth'))).not.toMatch(/shift|hours/i);
	});

	it('names the birth in each rule that is only for one, where both are sold', () => {
		const inWeeks = topicsFor('both').filter((each) => each.text.includes('weeks'));
		for (const { text } of inWeeks) {
			expect(text).toMatch(/for a birth, /i);
		}
	});

	it('says of unused hours only that both sides agree on them (ADR-0084)', () => {
		expect(topic('Hours not used').text).toBe('If there are hours left when your care ends, we’ll agree together what to do about them.');
		expect(JSON.stringify(topicsFor('postpartum'))).not.toMatch(/refund|expire/i);
	});
});

describe('careSold', () => {
	it.each([
		['birth', [240_000, undefined, undefined]],
		['postpartum', [undefined, 90_000, undefined]],
		['postpartum', [undefined, undefined, 4500]],
		['both', [240_000, undefined, 4500]],
		[undefined, [undefined, undefined, undefined]]
	] as const)('is %s by the Rates that are set', (sold, [birth, postpartum, hourlyCents]) => {
		const rates = [
			{ kind: 'birth' as const, amountCents: birth },
			{ kind: 'postpartum' as const, amountCents: postpartum }
		];
		expect(careSold({ rates, postpartumHours: { hourlyCents } })).toBe(sold);
	});
});

describe('draftTerms', () => {
	it.each<CareSold>(['birth', 'postpartum', 'both'])('makes terms that can be saved from the usual topics where the Practice sells %s', (care) => {
		const answers = Object.assign({}, ...usual(care).map((each) => exampleAnswers(each))) as Record<string, string>;
		const prose = draftTerms(usual(care), answers);
		const terms = readTerms(prose);

		expect(termsProblems(terms)).toEqual([]);
	});

	it('puts the topics between the dates and the signing, with nothing left to settle', () => {
		const picked = [topic('Paying'), topic('Photos')];
		const prose = draftTerms(picked, exampleAnswers(topic('Paying')));
		const terms = readTerms(prose);

		expect(terms.opening).toBe('This agreement is between {{practice_name}} and {{client_name}} for doula services.');
		expect(terms.sections.map(({ title }) => title)).toEqual(['Dates of care', 'Paying', 'Photos', 'Signing']);
		expect(termsProblems(terms)).toEqual([]);
	});

	it('says the price by itself where no topic does', () => {
		const { sections } = readTerms(draftTerms([topic('Photos')], {}));
		expect(sections.map(({ title }) => title)).toEqual(['Dates of care', 'Price', 'Photos', 'Signing']);
	});
});
