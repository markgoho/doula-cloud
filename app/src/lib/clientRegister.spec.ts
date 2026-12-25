import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	CARE_HEADING,
	NO_CARE_HEADING,
	NO_CARE_MESSAGE,
	NO_CARE_WRONG_ADDRESS_MESSAGE,
	contractStatusLabel,
	contractVoidedNotice,
	engagementLabel,
	engagementWhen,
	engagementStatusLabel
} from './clientRegister';

describe('engagementStatusLabel', () => {
	it.each([
		['intake', 'Getting started'],
		['active', 'Ongoing'],
		['completed', 'Care ended']
	])('labels "%s" as "%s"', (status, label) => {
		expect(engagementStatusLabel(status)).toBe(label);
	});

	it('throws for a status this build has not labeled, rather than falling back to the raw value', () => {
		expect(() => engagementStatusLabel('postpartum')).toThrow(/no Client wording/);
	});
});

describe('engagementWhen', () => {
	it('gives the due date, a calendar day that no zone moves', () => {
		expect(
			engagementWhen(
				{ practiceName: 'Riverside Doulas', createdAt: '2026-03-12T20:00:00Z', dueDate: '2027-03-04' },
				'America/Los_Angeles'
			)
		).toBe('Due Mar 4, 2027');
	});

	it('names the kind of care where the BFF sends one', () => {
		const engagement = { practiceName: 'Riverside Doulas', createdAt: '2026-03-12T20:00:00Z' };

		expect(engagementWhen({ ...engagement, kind: 'birth', dueDate: '2027-03-04' }, 'America/New_York')).toBe(
			'Birth care, due Mar 4, 2027'
		);
		expect(engagementWhen({ ...engagement, kind: 'postpartum' }, 'America/New_York')).toBe(
			'Postpartum care, started Mar 12, 2026'
		);
	});

	// After a loss the BFF sends no due date and no kind, so nothing about a due date,
	// a birth or a baby can appear: the line is the start date.
	it('gives only the start date where the BFF sends no due date', () => {
		const line = engagementWhen(
			{ practiceName: 'Riverside Doulas', createdAt: '2026-03-12T20:00:00Z' },
			'America/New_York'
		);

		expect(line).toBe('Started Mar 12, 2026');
		expect(line).not.toMatch(/due|birth|baby/i);
	});
});

describe('engagementLabel', () => {
	// `createdAt` is an instant, printed in the reader's zone: 20:00Z is
	// Mar 12 in New York and already Mar 13 in Tokyo. The block names its
	// zone rather than trusting the runner's (#1982), the way
	// dates.zone.spec.ts does; Vitest runs each spec file in its own fork.
	const runnerZone = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = 'America/New_York';
	});
	afterAll(() => {
		process.env.TZ = runnerZone;
	});

	it('carries the Practice name and when the Engagement began', () => {
		expect(
			engagementLabel({ practiceName: 'Riverside Doulas', createdAt: '2026-03-12T20:00:00Z' }, 'America/New_York')
		).toBe('Riverside Doulas, started Mar 12, 2026');
	});

	// #310's own reason to exist: two Engagements at the same Practice, the
	// same status even, must still read apart -- ADR-0015 lifted the
	// one-Engagement-per-Practice assumption, and Practice name alone (or
	// Practice name plus status) can no longer be trusted to differ.
	it('tells two Engagements at the same Practice, in the same status, apart', () => {
		const first = engagementLabel({ practiceName: 'Riverside Doulas', createdAt: '2024-06-01T20:00:00Z' }, 'America/New_York');
		const second = engagementLabel({ practiceName: 'Riverside Doulas', createdAt: '2026-03-12T20:00:00Z' }, 'America/New_York');

		expect(first).not.toBe(second);
	});

	// The register is narrow on purpose (GLOSSARY.md's Engagement entry):
	// kind, the birth outcome and the ending reason have no Client word at
	// all. The input type only holds what the register allows, so this
	// asserts none of those staff-only facts, even passed in by a caller
	// that ignores the type, reach the words a Client reads.
	it('never carries a staff-only fact, even if a caller ignores the input type', () => {
		const staffLeaking = {
			practiceName: 'Riverside Doulas',
			createdAt: '2026-03-12T20:00:00Z',
			kind: 'birth',
			birthOutcome: 'stillbirth',
			endingReason: 'family moved away'
		};

		const label = engagementLabel(staffLeaking, 'America/New_York');

		expect(label).not.toMatch(/birth|stillbirth|family moved away/i);
	});
});

describe('contractStatusLabel', () => {
	it.each([
		['draft', 'Being prepared'],
		['sent', 'Ready for your signature'],
		['signed', 'Signed'],
		['voided', 'No longer active']
	])('labels "%s" as "%s"', (status, label) => {
		expect(contractStatusLabel(status)).toBe(label);
	});

	it('throws for an unlabeled contract status', () => {
		expect(() => contractStatusLabel('archived')).toThrow(/no Client wording/);
	});
});

describe('contractVoidedNotice', () => {
	it('names the Practice and makes no claim about an Invoice', () => {
		expect(contractVoidedNotice('Rooted Birth Collective')).toBe('Rooted Birth Collective ended this contract.');
	});
});

describe('the register nouns', () => {
	it('CARE_HEADING is the heading form of "my care"', () => {
		expect(CARE_HEADING).toBe('Your care');
	});

	it('NO_CARE_MESSAGE never says Engagement', () => {
		expect(NO_CARE_MESSAGE).not.toMatch(/engagement/i);
	});

	// #1116: the heading names the state, which is what leaves the
	// paragraph beneath it free to say what to do about it.
	it('NO_CARE_HEADING names the state, and the message does not repeat it', () => {
		expect(NO_CARE_HEADING).toBe("You don't have care set up yet");
		expect(NO_CARE_HEADING).not.toMatch(/engagement/i);
		expect(NO_CARE_MESSAGE).not.toContain(NO_CARE_HEADING);
	});

	it('NO_CARE_WRONG_ADDRESS_MESSAGE gives the other cause a way out, and never says Engagement', () => {
		expect(NO_CARE_WRONG_ADDRESS_MESSAGE).toMatch(/sign out/i);
		expect(NO_CARE_WRONG_ADDRESS_MESSAGE).not.toMatch(/engagement/i);
	});
});
