import { describe, expect, it } from 'vitest';
import { blanksIn, readTerms, termsProblems } from './contractProse.js';
import { draftTerms, exampleAnswers, TOPICS, topicText } from './contractTopics.js';

const topic = (title: string) => TOPICS.find((each) => each.title === title)!;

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

describe('draftTerms', () => {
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
