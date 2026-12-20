import { defined } from '#testing/defined.js';
import { describe, expect, it } from 'vitest';
import type { Field } from './clientFieldTemplate.js';
import { answerSections, fieldValueText, NOT_ANSWERED } from './intakeAnswers.js';
import { blankAnswers } from './intakeDraft.svelte.js';
import { DETAILS_STEPS } from './intakeJourney.js';

const basePath = '/practices/p1/clients/new';

function phoneRow(phone: string): string | undefined {
	return defined(answerSections({ ...blankAnswers(), phone }, [], basePath, DETAILS_STEPS)[0]).answers.find(
		(answer) => answer.label === 'Phone number'
	)?.value;
}

function field(partial: Partial<Field> & { id: string }): Field {
	return { type: 'short_text', label: partial.id, order: 0, archived: false, ...partial };
}

describe('fieldValueText', () => {
	it('reads a text answer as itself', () => {
		expect(fieldValueText(field({ id: 'a' }), 'Peanuts')).toBe('Peanuts');
	});

	it('reads an unanswered text question as unanswered', () => {
		expect(fieldValueText(field({ id: 'a' }), '  ')).toBe(NOT_ANSWERED);
		expect(fieldValueText(field({ id: 'a' }), undefined)).toBe(NOT_ANSWERED);
	});

	it('joins the choices of a multi-select', () => {
		expect(fieldValueText(field({ id: 'a', type: 'multi_select' }), ['Photos', 'Email'])).toBe(
			'Photos, Email'
		);
	});

	it('reads a multi-select with nothing chosen as unanswered', () => {
		expect(fieldValueText(field({ id: 'a', type: 'multi_select' }), [])).toBe(NOT_ANSWERED);
	});

	// An unticked checkbox is an answer, not a blank.
	it('reads a checkbox as a yes or a no', () => {
		expect(fieldValueText(field({ id: 'a', type: 'checkbox' }), true)).toBe('Yes');
		expect(fieldValueText(field({ id: 'a', type: 'checkbox' }), undefined)).toBe('No');
	});
});

function rowLabels(answers: ReturnType<typeof answerSections>[number]['answers']): string[] {
	return answers.map((answer) => answer.label);
}

describe('answerSections', () => {
	// #2033: one row each, so a heading over each repeated its only row.
	it('puts every built-in question in one group with no heading, answered or not', () => {
		const sections = answerSections({ ...blankAnswers(), givenName: 'Sarah' }, [], basePath);

		expect(sections).toHaveLength(1);
		expect(defined(sections[0]).heading).toBeUndefined();
		expect(rowLabels(defined(sections[0]).answers)).toEqual([
			'Name',
			'Date of birth',
			'Email address',
			'Phone number',
			'Address'
		]);
		expect(defined(sections[0]).answers[0]).toEqual({
			label: 'Name',
			value: 'Sarah',
			changes: 'name',
			changeHref: `${basePath}/name?from=check`
		});
		expect(defined(sections[0]).answers[1]?.value).toBe(NOT_ANSWERED);
	});

	// #2558: three name boxes, one row, one Change.
	it.each([
		['all three', { givenName: 'Nadia', familyName: 'Haddad', preferredName: 'Nay' }, 'Nadia Haddad, called Nay'],
		['no preferred name', { givenName: 'Nadia', familyName: 'Haddad' }, 'Nadia Haddad'],
		['given name only', { givenName: ' Nadia ' }, 'Nadia'],
		['a preferred name alone', { preferredName: 'Nay' }, 'Called Nay'],
		['nothing', {}, NOT_ANSWERED]
	])('reads the name as one row: %s', (_case, parts, expected) => {
		const sections = answerSections({ ...blankAnswers(), ...parts }, [], basePath, DETAILS_STEPS);

		expect(defined(sections[0]).answers[0]?.value).toBe(expected);
	});

	// #1610: the details journey never asks the name, so it has no row.
	it('lists only the steps a details journey asks', () => {
		const sections = answerSections(blankAnswers(), [], basePath, DETAILS_STEPS);

		expect(rowLabels(defined(sections[0]).answers)).toEqual([
			'Name',
			'Date of birth',
			'Email address',
			'Phone number',
			'Address'
		]);
		expect(defined(sections[0]).answers[0]?.changeHref).toBe(`${basePath}/name?from=check`);
	});

	// #2147: a US number reads in one form; any other reads as typed.
	it('reads a US phone number in one form and any other as typed', () => {
		expect(phoneRow('585 555 0142')).toBe('(585) 555-0142');
		expect(phoneRow('+44 7911 123456')).toBe('+44 7911 123456');
		expect(phoneRow('  ')).toBe(NOT_ANSWERED);
	});

	// #2033: GOV.UK shows an address as one row with its lines joined.
	it('reads the address as one row, its answered lines joined, with one Change', () => {
		const sections = answerSections(
			{
				...blankAnswers(),
				addressLine1: '12 Lake Avenue',
				addressLocality: 'Rochester',
				addressRegion: 'NY',
				addressPostalCode: '14608'
			},
			[],
			basePath,
			DETAILS_STEPS
		);

		expect(defined(sections[0]).answers.at(-1)).toEqual({
			label: 'Address',
			value: '12 Lake Avenue, Rochester, NY 14608',
			changes: 'address',
			changeHref: `${basePath}/address?from=check`
		});
	});

	it('reads an address with no line answered as unanswered', () => {
		const sections = answerSections(blankAnswers(), [], basePath, DETAILS_STEPS);

		expect(defined(sections[0]).answers.at(-1)?.value).toBe(NOT_ANSWERED);
	});

	// GOV.UK's Check answers shows a date the way a person says it, and
	// `dates.ts` is where every other screen in the app formats one.
	it('reads the date of birth back in words, not as it is stored', () => {
		const sections = answerSections({ ...blankAnswers(), dateOfBirth: '1988-02-09' }, [], basePath, DETAILS_STEPS);

		expect(defined(sections[0]).answers[1]?.value).toBe('Feb 9, 1988');
	});

	it('leaves an unanswered date of birth unanswered rather than formatting a blank', () => {
		const sections = answerSections(blankAnswers(), [], basePath, DETAILS_STEPS);

		expect(defined(sections[0]).answers[1]?.value).toBe(NOT_ANSWERED);
	});

	it('sends each Change link back to the question that asked it', () => {
		const sections = answerSections(blankAnswers(), [], basePath, DETAILS_STEPS);

		expect(defined(sections[0]).answers.map((answer) => answer.changeHref)).toEqual([
			`${basePath}/name?from=check`,
			`${basePath}/date-of-birth?from=check`,
			`${basePath}/email?from=check`,
			`${basePath}/phone?from=check`,
			`${basePath}/address?from=check`
		]);
	});

	// #2621: the Practice's own questions are one row and one Change, every question kept.
	it('reads the own questions of a Practice as one row grouped by page, with one Change to the first', () => {
		const sections = answerSections(
			{ ...blankAnswers(), fieldValues: { allergies: 'Peanuts' } },
			[
				{
					heading: 'Health',
					fields: [field({ id: 'allergies', label: 'Allergies' }), field({ id: 'doc', label: 'Doctor' })]
				},
				{ heading: 'Birth', fields: [field({ id: 'plan', label: 'Birth plan' })] }
			],
			basePath,
			DETAILS_STEPS,
			'Rooted Birth Collective'
		);

		expect(sections).toHaveLength(1);
		expect(rowLabels(defined(sections[0]).answers)).toEqual([
			'Name',
			'Date of birth',
			'Email address',
			'Phone number',
			'Address',
			'What else Rooted Birth Collective asks'
		]);
		expect(defined(sections[0]).answers.at(-1)).toEqual({
			label: 'What else Rooted Birth Collective asks',
			value: 'Allergies: Peanuts. Doctor: Not answered. Birth plan: Not answered',
			groups: [
				{ heading: 'Health', lines: ['Allergies: Peanuts', 'Doctor: Not answered'] },
				{ heading: 'Birth', lines: ['Birth plan: Not answered'] }
			],
			changes: 'What else Rooted Birth Collective asks',
			changeHref: `${basePath}/sections/0?from=check`
		});
	});

	it('stays one row however many questions a Practice asks, and adds none when it asks none', () => {
		const many = Array.from({ length: 12 }, (_, index) => field({ id: `q${index}`, label: `Question ${index}` }));
		const asked = answerSections(blankAnswers(), [{ heading: 'Everything', fields: many }], basePath, DETAILS_STEPS);

		expect(defined(asked[0]).answers).toHaveLength(6);
		expect(defined(asked[0]).answers.at(-1)?.label).toBe('What else this Practice asks');
		const sections = answerSections(blankAnswers(), [], basePath, DETAILS_STEPS);
		expect(defined(sections[0]).answers).toHaveLength(5);
	});
});
