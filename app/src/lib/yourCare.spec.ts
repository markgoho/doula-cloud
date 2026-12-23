import { describe, expect, it } from 'vitest';
import {
	careEndedLabel,
	careFacts,
	contactOf,
	doulasHeading,
	lastSaid,
	nextVisit,
	otherVisits,
	visitRows,
	visitWhen,
	whatNeedsYou,
	withUsedAsPast,
	type LastMessage
} from './yourCare.js';
import type { PortalHours } from './hours.js';
import type { PortalVisit } from './portalVisits.js';

const ZONE = 'America/New_York';
const NOW = new Date('2026-12-16T15:00:00Z');
const HREFS = { contract: '/contract', birthPlan: '/birth-plan', invoices: '/invoices' };

function visit(overrides: Partial<PortalVisit>): PortalVisit {
	return {
		visitId: 'v1',
		scheduledAt: '2026-12-19T16:00:00Z',
		doulaName: 'Priya Raman',
		hasHappened: false,
		...overrides
	};
}

function message(overrides: Partial<LastMessage>): LastMessage {
	return {
		messageId: 'm1',
		senderId: 'staff-1',
		senderType: 'staff',
		senderName: 'Priya Raman',
		body: 'See you Saturday.',
		createdAt: '2026-12-15T15:00:00Z',
		...overrides
	};
}

describe('nextVisit and otherVisits', () => {
	const done = visit({ visitId: 'done', scheduledAt: '2026-11-01T16:00:00Z', hasHappened: true });
	const soon = visit({ visitId: 'soon', scheduledAt: '2026-12-19T16:00:00Z' });
	const later = visit({ visitId: 'later', scheduledAt: '2027-01-05T16:00:00Z' });

	it('names the soonest visit still to come', () => {
		expect(nextVisit([done, later, soon])?.visitId).toBe('soon');
	});

	it('names none when every visit has happened', () => {
		expect(nextVisit([done])).toBeUndefined();
	});

	it('leaves the next visit out of the rest', () => {
		expect(otherVisits([done, later, soon]).map((each) => each.visitId)).not.toContain('soon');
		expect(otherVisits([done, later, soon])).toHaveLength(2);
	});
});

const used = (overrides: Partial<PortalHours['visits'][number]>) => ({ visitId: 'night', minutes: 480, kind: 'overnight' as const, doulaName: 'Lena Vasquez', ...overrides });
const lines = (items: PortalVisit[], hours: PortalHours['visits'], hasMore = false) =>
	visitRows(items, hours, hasMore, ZONE).map(({ length, when }) => [length, when]);

describe('the hours a visit used, in the list of visits', () => {
	const night = visit({ visitId: 'night', scheduledAt: '2026-12-11T03:00:00Z', hasHappened: true });
	const plain = visit({ visitId: 'plain', scheduledAt: '2026-12-01T16:00:00Z', hasHappened: true });

	it('leads with the length where a visit used hours, and only there', () => {
		expect(lines([night, plain], [used({})])).toEqual([['8 hours overnight', 'Dec 10, 2026'], [undefined, 'Dec 1, 2026']]);
	});

	it('keeps visits after the next one first, soonest first', () => {
		const items = [visit({ visitId: 'c', scheduledAt: '2027-01-09T16:00:00Z' }), visit({ visitId: 'b', scheduledAt: '2027-01-05T16:00:00Z' }), visit({}), plain];
		expect(visitRows(items, [], false, ZONE).map((row) => row.visitId)).toEqual(['b', 'c', 'plain']);
	});

	it('puts a visit nobody booked a time for in its place by date, and one with no date last', () => {
		const unbooked = [used({ visitId: 'none', kind: 'daytime', minutes: 60 }), used({ visitId: 'also', minutes: 120, kind: 'daytime' }), used({ visitId: 'unbooked', at: '2026-12-05T16:00:00Z' })];
		expect(visitRows([night, plain], unbooked, false, ZONE).map((row) => row.visitId)).toEqual(['night', 'unbooked', 'plain', 'none', 'also']);
	});

	it('holds a visit back until the pages read reach its date', () => {
		const older = [used({ visitId: 'older', at: '2026-11-20T16:00:00Z' }), used({ visitId: 'none' })];
		expect(visitRows([night, plain], older, true, ZONE).map((row) => row.visitId)).toEqual(['night', 'plain']);
		expect(visitRows([night, plain], older, false, ZONE).map((row) => row.visitId)).toEqual(['night', 'plain', 'older', 'none']);
	});

	it('counts a visit with its length recorded before its planned end as past', () => {
		const early = visit({ visitId: 'night' });
		const counted = withUsedAsPast([early], [used({})]);
		expect(nextVisit(counted)).toBeUndefined();
		expect(withUsedAsPast([early], [])).toEqual([early]);
	});
});

describe('visitWhen', () => {
	it('says today with the clock', () => {
		expect(visitWhen({ scheduledAt: '2026-12-16T22:30:00Z' }, ZONE, NOW)).toBe('Today, 5:30pm');
	});

	it('says tomorrow with the clock', () => {
		expect(visitWhen({ scheduledAt: '2026-12-17T14:00:00Z' }, ZONE, NOW)).toBe('Tomorrow, 9:00am');
	});

	it.each([
		['in spring', '2027-03-14T04:30:00Z', '2027-03-14T14:00:00Z', '2027-03-15T14:00:00Z'],
		['in autumn', '2027-11-07T04:30:00Z', '2027-11-08T15:00:00Z', '2027-11-09T15:00:00Z']
	])('says tomorrow for the next calendar day only, at the clock change %s', (_when, now, next, after) => {
		expect(visitWhen({ scheduledAt: next }, ZONE, new Date(now))).toMatch(/^Tomorrow, /);
		expect(visitWhen({ scheduledAt: after }, ZONE, new Date(now))).not.toMatch(/Tomorrow/);
	});

	it('gives a later day by its date', () => {
		expect(visitWhen({ scheduledAt: '2026-12-19T16:00:00Z' }, ZONE, NOW)).toMatch(/Dec 19/);
	});
});

describe('whatNeedsYou', () => {
	it('is empty when nothing waits on her', () => {
		expect(whatNeedsYou({ status: 'signed' }, 0, 0)).toEqual([]);
		expect(whatNeedsYou({ status: 'voided' }, 0, 0)).toEqual([]);
		expect(whatNeedsYou(undefined, 0, 0)).toEqual([]);
	});

	it('puts a contract to sign before money to pay', () => {
		const needs = whatNeedsYou({ status: 'sent' }, 1, 75_000);

		expect(needs.map((need) => need.kind)).toEqual(['contract', 'invoice']);
		expect(needs[0]?.actionLabel).toBe('Read and sign your contract');
		expect(needs[1]).toMatchObject({ figure: '$750.00', actionLabel: 'Pay this invoice' });
	});

	it('asks for more hours to be agreed to before money to pay', () => {
		const waitingHours = { id: 'a', state: 'waiting', minutes: 600, amountCents: 45_000, added: { at: '', by: '' }, terms: [] } as const;
		const needs = whatNeedsYou({ status: 'signed', waitingHours: { ...waitingHours, terms: [] } }, 1, 75_000);

		expect(needs.map((need) => need.kind)).toEqual(['hours', 'invoice']);
		expect(needs[0]).toMatchObject({ status: 'To agree to', title: '10 more hours', figure: '$450.00', actionLabel: 'Read and agree' });
	});

	it('shows no figure for hours sent with no price', () => {
		const waitingHours = { id: 'a', state: 'waiting' as const, minutes: 600, added: { at: '', by: '' }, terms: [] };

		expect(whatNeedsYou({ status: 'signed', waitingHours }, 0, 0)[0]?.figure).toBeUndefined();
	});

	it('counts several open invoices', () => {
		const [need] = whatNeedsYou(undefined, 2, 150_000);

		expect(need).toMatchObject({ figure: '$1,500.00', figureNote: '2 invoices', actionLabel: 'See your invoices' });
	});
});

function birthPlanValue(base: Omit<Parameters<typeof careFacts>[0], 'birthPlan'>, birthPlan?: { acknowledgedAt?: string }) {
	return careFacts({ ...base, offersBirthPlan: true, birthPlan }).find((fact) => fact.label === 'Birth plan')?.value;
}

describe('careFacts', () => {
	const base = { offersBirthPlan: false, totalToPayCents: 0, timeZone: ZONE, hrefs: HREFS, now: NOW };

	it('reads a signed contract with its day', () => {
		const facts = careFacts({ ...base, contract: { status: 'signed', signedAt: '2026-10-21T20:00:00Z' } });

		expect(facts[0]).toMatchObject({ value: 'Contract, signed Oct 21', href: '/contract' });
	});

	it('reads a signed contract with no day', () => {
		expect(careFacts({ ...base, contract: { status: 'signed' } })[0]?.value).toBe('Contract, signed');
	});

	it('reads a voided contract', () => {
		expect(careFacts({ ...base, contract: { status: 'voided' } })[0]?.value).toBe('Contract, no longer active');
	});

	it('leaves a contract still to sign to the needs above', () => {
		expect(careFacts({ ...base, contract: { status: 'sent' } }).map((fact) => fact.label)).toEqual(['Invoices']);
	});

	it('names the three states of a birth plan', () => {
		expect(birthPlanValue(base)).toBe('No birth plan yet');
		expect(birthPlanValue(base, {})).toBe('Birth plan, ready to read');
		expect(birthPlanValue(base, { acknowledgedAt: '2026-12-02T15:00:00Z' })).toBe('Birth plan, read Dec 2');
	});

	it('offers no birth plan where none is offered', () => {
		expect(careFacts({ ...base }).map((fact) => fact.label)).toEqual(['Invoices']);
	});

	it('says what is owed, or that nothing is', () => {
		expect(careFacts({ ...base, totalToPayCents: 75_000 })[0]?.value).toBe('Invoices');
		expect(careFacts({ ...base })[0]?.value).toBe('Invoices, nothing to pay');
	});

	it('adds who pays when that is confirmed', () => {
		const facts = careFacts({ ...base, paidBy: 'Excellus' });

		expect(facts.at(-1)).toMatchObject({ label: 'Paid by', value: 'Paid by Excellus' });
	});
});

describe('careEndedLabel', () => {
	it('is "Care ended" once care has ended', () => {
		expect(careEndedLabel(true)).toBe('Care ended');
	});

	it('is nothing while care goes on', () => {
		expect(careEndedLabel(false)).toBeUndefined();
	});
});

describe('doulasHeading', () => {
	it('counts one doula or several, and falls back to the thread when there is none', () => {
		expect(doulasHeading([{ name: 'Priya Raman' }])).toBe('Your doula');
		expect(doulasHeading([{ name: 'Bethany Kroll' }, { name: 'Priya Raman' }])).toBe('Your doulas');
		expect(doulasHeading([])).toBe('Messages');
	});
});

describe('lastSaid', () => {
	it('puts the words under whoever said them', () => {
		expect(lastSaid(message({}), ZONE, NOW)).toEqual({ words: 'Priya Raman: See you Saturday.', when: 'Dec 15' });
		expect(lastSaid(message({ senderType: 'client', senderName: 'Camille' }), ZONE, NOW)?.words).toBe('You: See you Saturday.');
	});

	it('is nothing when nothing was said', () => {
		expect(lastSaid(undefined, ZONE, NOW)).toBeUndefined();
		expect(lastSaid(message({ body: '' }), ZONE, NOW)).toBeUndefined();
	});
});

describe('contactOf', () => {
	it('prefers the doula of the next visit', () => {
		const contact = contactOf(visit({ doulaName: 'Bethany Kroll' }), message({}), 'Rooted', ZONE, NOW);

		expect(contact).toMatchObject({ name: 'Bethany Kroll', isPerson: true, preview: 'See you Saturday.', when: 'Dec 15' });
	});

	it('carries the picture of the person it names, from the visit or from the message', () => {
		const next = contactOf(visit({ doulaName: 'Bethany Kroll', doulaPicture: 'v1' }), message({ senderPicture: 'v2' }), 'Rooted', ZONE, NOW);
		const writer = contactOf(visit({ doulaName: '', doulaPicture: 'v1' }), message({ senderPicture: 'v2' }), 'Rooted', ZONE, NOW);
		const writerAlone = contactOf(undefined, message({ senderPicture: 'v2' }), 'Rooted', ZONE, NOW);
		const practice = contactOf(undefined, message({ senderType: 'client', senderPicture: 'v2' }), 'Rooted', ZONE, NOW);

		expect(next.picture).toBe('v1');
		expect(writer.picture).toBe('v2');
		expect(writerAlone.picture).toBe('v2');
		expect(practice.picture).toBeUndefined();
	});

	it('falls back to whoever wrote last', () => {
		expect(contactOf(undefined, message({}), 'Rooted', ZONE, NOW).name).toBe('Priya Raman');
	});

	it('falls back to the Practice, a neutral mark, when no person is known', () => {
		const contact = contactOf(undefined, message({ senderType: 'client', senderName: 'Camille' }), 'Rooted', ZONE, NOW);

		expect(contact).toMatchObject({ name: 'Rooted', isPerson: false, preview: 'You: See you Saturday.' });
	});

	it('names a file when a message has no words', () => {
		const contact = contactOf(undefined, message({ body: '', attachmentFilename: 'plan.pdf' }), 'Rooted', ZONE, NOW);

		expect(contact.preview).toBe('plan.pdf');
	});

	it('has nothing to preview with no message', () => {
		expect(contactOf(undefined, undefined, 'Rooted', ZONE, NOW)).toEqual({ name: 'Rooted', isPerson: false, preview: undefined, when: undefined });
	});

	it('has nothing to preview when a message is empty', () => {
		expect(contactOf(undefined, message({ body: '' }), 'Rooted', ZONE, NOW).preview).toBeUndefined();
	});
});

describe('the words for a person the care is shared with (ADR-0083)', () => {
	const access = { id: 'support-1', name: 'Alex Rivera', seesMessages: true };
	const base = { offersBirthPlan: false, totalToPayCents: 0, timeZone: ZONE, hrefs: HREFS, now: NOW };
	const theirs = message({ senderType: 'client', senderName: 'Alex Rivera', supportPersonId: access.id });

	it('heads the doulas as somebody else\'s', () => {
		expect(doulasHeading([{ name: 'Priya Raman' }], access)).toBe('Doula');
		expect(doulasHeading([{ name: 'Bethany Kroll' }, { name: 'Priya Raman' }], access)).toBe('Doulas');
		expect(doulasHeading([], access)).toBe('Messages');
		expect(doulasHeading([], { ...access, seesMessages: false })).toBe('Practice');
	});

	it('lists the birth plan and no money', () => {
		expect(careFacts({ ...base, offersBirthPlan: true, isShared: true }).map((fact) => fact.label)).toEqual(['Birth plan']);
		expect(careFacts({ ...base, isShared: true })).toEqual([]);
	});

	it('says You to whoever wrote the message, and a name to the other', () => {
		const clients = message({ senderType: 'client', senderName: 'Camille' });
		expect(lastSaid(theirs, ZONE, NOW)?.words).toBe('Alex Rivera: See you Saturday.');
		expect(lastSaid(theirs, ZONE, NOW, access.id)?.words).toBe('You: See you Saturday.');
		expect(lastSaid(clients, ZONE, NOW, access.id)?.words).toBe('Camille: See you Saturday.');
		expect(contactOf(undefined, theirs, 'Rooted', ZONE, NOW).preview).toBe('Alex Rivera: See you Saturday.');
		expect(contactOf(undefined, theirs, 'Rooted', ZONE, NOW, access.id).preview).toBe('You: See you Saturday.');
	});
});
