import { describe, expect, it } from 'vitest';
import type { Field } from './clientFieldTemplate.js';
import { fieldValueText, NOT_ANSWERED, structuralAnswers } from './intakeAnswers.js';
import { blankAnswers } from './intakeDraft.svelte.js';
import { DETAILS_STEPS } from './intakeJourney.js';

const basePath = '/practices/p1/clients/new';

function phoneRow(phone: string): string | undefined {
	return structuralAnswers({ ...blankAnswers(), phone }, basePath, DETAILS_STEPS).find(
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

function rowLabels(answers: ReturnType<typeof structuralAnswers>): string[] {
	return answers.map((answer) => answer.label);
}

describe('structuralAnswers', () => {
	it('gives every built-in question a row, answered or not', () => {
		const rows = structuralAnswers({ ...blankAnswers(), givenName: 'Sarah' }, basePath, DETAILS_STEPS);

		expect(rowLabels(rows)).toEqual([
			'Name',
			'Date of birth',
			'Email address',
			'Phone number',
			'Address'
		]);
		expect(rows[0]).toEqual({
			label: 'Name',
			value: 'Sarah',
			changes: 'name',
			changeHref: `${basePath}/name?from=check`
		});
		expect(rows[1]?.value).toBe(NOT_ANSWERED);
	});

	// #2558: three name boxes, one row, one Change.
	it.each([
		['all three', { givenName: 'Nadia', familyName: 'Haddad', preferredName: 'Nay' }, 'Nadia Haddad, called Nay'],
		['no preferred name', { givenName: 'Nadia', familyName: 'Haddad' }, 'Nadia Haddad'],
		['given name only', { givenName: ' Nadia ' }, 'Nadia'],
		['a preferred name alone', { preferredName: 'Nay' }, 'Called Nay'],
		['nothing', {}, NOT_ANSWERED]
	])('reads the name as one row: %s', (_case, parts, expected) => {
		const rows = structuralAnswers({ ...blankAnswers(), ...parts }, basePath, DETAILS_STEPS);

		expect(rows[0]?.value).toBe(expected);
	});

	// #1610: the details journey never asks the name, so it has no row.
	it('lists only the steps a details journey asks', () => {
		const rows = structuralAnswers(blankAnswers(), basePath, DETAILS_STEPS);

		expect(rowLabels(rows)).toEqual([
			'Name',
			'Date of birth',
			'Email address',
			'Phone number',
			'Address'
		]);
		expect(rows[0]?.changeHref).toBe(`${basePath}/name?from=check`);
	});

	// #2147: a US number reads in one form; any other reads as typed.
	it('reads a US phone number in one form and any other as typed', () => {
		expect(phoneRow('585 555 0142')).toBe('(585) 555-0142');
		expect(phoneRow('+44 7911 123456')).toBe('+44 7911 123456');
		expect(phoneRow('  ')).toBe(NOT_ANSWERED);
	});

	// #2033: GOV.UK shows an address as one row with its lines joined.
	it('reads the address as one row, its answered lines joined, with one Change', () => {
		const rows = structuralAnswers(
			{
				...blankAnswers(),
				addressLine1: '12 Lake Avenue',
				addressLocality: 'Rochester',
				addressRegion: 'NY',
				addressPostalCode: '14608'
			},
			basePath,
			DETAILS_STEPS
		);

		expect(rows.at(-1)).toEqual({
			label: 'Address',
			value: '12 Lake Avenue, Rochester, NY 14608',
			changes: 'address',
			changeHref: `${basePath}/address?from=check`
		});
	});

	it('reads an address with no line answered as unanswered', () => {
		const rows = structuralAnswers(blankAnswers(), basePath, DETAILS_STEPS);

		expect(rows.at(-1)?.value).toBe(NOT_ANSWERED);
	});

	// GOV.UK's Check answers shows a date the way a person says it, and
	// `dates.ts` is where every other screen in the app formats one.
	it('reads the date of birth back in words, not as it is stored', () => {
		const rows = structuralAnswers({ ...blankAnswers(), dateOfBirth: '1988-02-09' }, basePath, DETAILS_STEPS);

		expect(rows[1]?.value).toBe('Feb 9, 1988');
	});

	it('leaves an unanswered date of birth unanswered rather than formatting a blank', () => {
		const rows = structuralAnswers(blankAnswers(), basePath, DETAILS_STEPS);

		expect(rows[1]?.value).toBe(NOT_ANSWERED);
	});

	it('sends each Change link back to the question that asked it', () => {
		const rows = structuralAnswers(blankAnswers(), basePath, DETAILS_STEPS);

		expect(rows.map((answer) => answer.changeHref)).toEqual([
			`${basePath}/name?from=check`,
			`${basePath}/date-of-birth?from=check`,
			`${basePath}/email?from=check`,
			`${basePath}/phone?from=check`,
			`${basePath}/address?from=check`
		]);
	});
});
