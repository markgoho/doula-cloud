import { describe, expect, it, vi } from 'vitest';
import { CONNECTION_PROBLEM, RefusalError } from './formErrors.js';
import { HOURS_CHANGED } from './invoiceHours.js';
import { InvoicePlanning, splitEvenly, weekOfPregnancy, type InvoicePlanFacts } from './invoicePlan.svelte.js';
import { fixToday } from '#testing/fixedToday.js';
import { planFacts, workedHours as hours } from '#testing/invoicePlan.js';

const settings = '/practices/practice-1/settings/payments';

function start(facts: Partial<InvoicePlanFacts> = {}) {
	const all = planFacts(facts);
	return new InvoicePlanning('form', () => all);
}

const keys = (planning: InvoicePlanning) => planning.questions.map(({ key }) => key);
const rows = (planning: InvoicePlanning) => planning.answered.map(({ label, value }) => `${label}: ${value}`);
const labels = (planning: InvoicePlanning, index = 0) => planning.dueOptions(index).map(({ label, day }) => `${label} ${day}`);

const refusal = async (planning: InvoicePlanning) => {
	const before = planning.current;
	await planning.next();
	expect(planning.current).toBe(before);
	expect(planning.fieldError).toBe(planning.errors[0]!.message);
	return planning.errors[0]!;
};

const worked = async (loadHours = vi.fn().mockResolvedValue(hours), facts: Partial<InvoicePlanFacts> = {}) => {
	const planning = start({ loadHours, ...facts });
	await vi.waitFor(() => expect(planning.fill!.isLoading).toBe(false));
	return { planning, loadHours };
};

fixToday('2026-11-10');

describe('splitEvenly', () => {
	it.each([
		[180_000, 2, [90_000, 90_000]],
		[100_000, 3, [33_300, 33_300, 33_400]],
		[180_050, 2, [90_000, 90_050]]
	])('shares %i cents over %i payments of whole dollars, the last taking the rest', (total, count, parts) => {
		expect(splitEvenly(total, count)).toEqual(parts);
	});
});

describe('weekOfPregnancy', () => {
	it.each([
		['2026-12-20', 40],
		['2026-12-19', 39],
		['2026-11-29', 37]
	])('puts %s in week %i of a birth due December 20', (day, week) => {
		expect(weekOfPregnancy('2026-12-20', day)).toBe(week);
	});
});

describe('InvoicePlanning, which questions are asked', () => {
	it('asks how it is paid, when it is due and about reminders', () => {
		expect(keys(start())).toEqual(['how', 'due-0', 'remind']);
	});

	it('asks how the Practice bills first, where it never has', () => {
		expect(keys(start({ billingMode: undefined }))[0]).toBe('mode');
	});

	it('asks a reader who is told no money only when it is due and about reminders', () => {
		const planning = start({ leftCents: undefined });

		expect(keys(planning)).toEqual(['due-0', 'remind']);
		expect(planning.leftAfterCents).toBe(0);
		expect(planning.sendLabel('Send')).toBe('Send Invoice');
	});

	it('asks nothing about reminders where no email reaches the Client', () => {
		expect(keys(start({ isEmailed: false }))).toEqual(['how', 'due-0']);
	});

	it('asks how much where only part of it is billed, and which day where none offered fits', () => {
		const planning = start();
		planning.pickHow('part');
		planning.pickDue(0, 'other');

		expect(keys(planning)).toEqual(['how', 'part', 'due-0', 'day-0', 'remind']);
	});

	it('asks when each payment is due', () => {
		const planning = start();
		planning.pickHow('3');

		expect(keys(planning)).toEqual(['how', 'due-0', 'due-1', 'due-2', 'remind']);
		expect(planning.questions.map((question) => planning.title(question))).toEqual([
			'How should Millie Boyd pay the $1,800?',
			'When is the first payment due?',
			'When is the second payment due?',
			'When is the third payment due?',
			'Email Millie Boyd a reminder? (optional)'
		]);
	});
});

describe('InvoicePlanning, the choices', () => {
	it.each([
		{ why: 'an Owner', facts: {}, said: ['All at once', '2 payments of $900', '3 payments of $600', 'Part of it now'] },
		{ why: 'a price that does not divide', facts: { leftCents: 100_000 }, said: ['All at once', '2 payments of $500', '3 payments of about $333', 'Part of it now'] },
		{ why: 'shares that round up', facts: { leftCents: 425_000 }, said: ['All at once', '2 payments of $2,125', '3 payments of about $1,417', 'Part of it now'] },
		{ why: 'too little to split', facts: { leftCents: 250 }, said: ['All at once', '2 payments of about $1', 'Part of it now'] },
		{ why: 'a Doula, who may not raise several', facts: { isOwnerOrAdmin: false }, said: ['All at once', 'Part of it now'] }
	])('offers $why the ways to pay it', ({ facts, said }) => {
		expect(start(facts).howOptions.map(({ label }) => label)).toEqual(said);
	});

	it.each([
		{ why: 'with no birth due', facts: {}, said: ['In 7 days 2026-11-17', 'In 14 days 2026-11-24', 'In 30 days 2026-12-10'] },
		{ why: 'on terms of one day', facts: { termsDays: 1 }, said: ['In 1 day 2026-11-11', 'In 7 days 2026-11-17', 'In 14 days 2026-11-24'] },
		{ why: 'on terms of a week', facts: { termsDays: 7 }, said: ['In 7 days 2026-11-17', 'In 14 days 2026-11-24', 'In 30 days 2026-12-10'] },
		{ why: 'before a birth', facts: { birthDue: '2027-01-20' }, said: ['In 7 days 2026-11-17', 'In 30 days 2026-12-10', 'Week 36 2026-12-23', 'Week 37 2026-12-30'] },
		{ why: 'past week 36', facts: { birthDue: '2026-12-05' }, said: ['Week 37 2026-11-14', 'In 7 days 2026-11-17', 'In 30 days 2026-12-10'] }
	])('offers days $why, soonest first', ({ facts, said }) => {
		expect(labels(start(facts))).toEqual(said);
	});

	it('offers a later payment only days after the one before it, and forgets one that a change overtakes', () => {
		const planning = start({ birthDue: '2027-01-20' });
		planning.pickHow('2');
		planning.pickDue(0, 'week-36');

		expect(labels(planning, 1)).toEqual(['Week 37 2026-12-30', '30 days later 2027-01-22']);
		planning.pickDue(1, 'week-37');
		expect(planning.dueDay(1)).toBe('2026-12-30');
		planning.pickDue(0, 'other');
		planning.typeDay(0, '2027-01-25');

		expect(planning.dueDay(1)).toBeUndefined();
		expect(labels(planning, 1)).toEqual(['30 days later 2027-02-24']);
	});

	it('keeps the first day between all of it and a first part', () => {
		const planning = start();
		planning.pickHow('all');
		planning.pickDue(0, 'in-7');
		planning.pickHow('part');

		expect(planning.dueDay(0)).toBe('2026-11-17');
	});

	it('names the week of pregnancy a day falls in', () => {
		const planning = start({ birthDue: '2027-01-20' });

		expect(planning.weekWords('2026-12-23')).toBe('week 36');
		expect(planning.weekWords('2020-12-23')).toBeUndefined();
		expect(planning.weekWords('2026-12-')).toBeUndefined();
		expect(planning.weekWords(undefined)).toBeUndefined();
		expect(start().weekWords('2026-12-23')).toBeUndefined();
	});

	it('shows each reminder with the days it would go, less one whose day has come', () => {
		const planning = start();
		expect(planning.reminderOptions).toEqual([
			{ value: 'before', label: '3 days before', description: '' },
			{ value: 'after', label: '3 days after, if unpaid', description: '' }
		]);
		planning.pickHow('2');
		planning.pickDue(0, 'other');
		planning.typeDay(0, '2026-11-12');
		planning.pickDue(1, 'later');

		expect(planning.reminderOptions.map(({ description }) => description)).toEqual(['Dec 9', 'Nov 15, Dec 15']);
		planning.pickHow('all');
		planning.pickDue(0, 'other');
		planning.typeDay(0, '2026-11-12');
		expect(planning.reminderOptions.map(({ value }) => value)).toEqual(['after']);
	});

	it('starts with the reminders this Practice chose last time', () => {
		expect(start({ lastReminders: ['after'] }).chosenReminders.map(({ value }) => value)).toEqual(['after']);
	});
});

describe('InvoicePlanning, one question after another', () => {
	it('goes to the next question still open, lists what was answered and ends at the check', async () => {
		const planning = start();
		planning.pickHow('all');
		await planning.next();
		expect(planning.current).toBe('due-0');
		expect(rows(planning)).toEqual(['Amount: $1,800']);
		planning.pickDue(0, 'in-7');
		await planning.next();
		expect(planning.current).toBe('remind');
		planning.reminders = ['before', 'after'];
		await planning.next();

		expect(planning.question).toBeUndefined();
		expect(rows(planning)).toEqual(['Amount: $1,800', 'Due: Nov 17', 'Reminders: Nov 14, Nov 20 if unpaid']);
		expect(planning.sendLabel('Send')).toBe('Send $1,800 Invoice');
		expect(planning.plan).toEqual({
			billingMode: undefined,
			invoices: [{ amountCents: 180_000, due: { dueOn: '2026-11-17' } }],
			hours: undefined,
			reminders: ['before', 'after']
		});
	});

	it('counts nothing as sent while the part is not an amount yet', () => {
		const planning = start();
		planning.pickHow('part');

		expect(planning.leftAfterCents).toBe(180_000);
	});

	it('comes straight back to the check from a Change', async () => {
		const planning = start({ isEmailed: false });
		planning.pickHow('all');
		await planning.next();
		planning.pickDue(0, 'in-7');
		await planning.next();
		planning.go('how');
		expect(rows(planning)).toEqual([]);
		planning.pickHow('part');
		await planning.next();
		expect(planning.current).toBe('part');
		planning.part = '300';
		await planning.next();

		expect(planning.current).toBe('due-1');
		expect(rows(planning)).toEqual(['Amount: $300 of $1,800', '$300 due: Nov 17']);
		planning.pickDue(1, 'not-now');
		await planning.next();

		expect(planning.current).toBe('check');
		expect(rows(planning)).toEqual(['Amount: $300 of $1,800', '$300 due: Nov 17', '$1,500 due: Not now']);
		expect(planning.leftAfterCents).toBe(150_000);
		expect(planning.sendLabel('Send')).toBe('Send $300 Invoice');
		expect(planning.plan.invoices).toEqual([{ amountCents: 30_000, due: { dueOn: '2026-11-17' } }]);
		expect(planning.plan.reminders).toBeUndefined();
	});

	it('sends a retainer and the rest together, the rest due in a week of pregnancy', async () => {
		const planning = start({ birthDue: '2027-01-20', isEmailed: false });
		planning.pickHow('part');
		planning.part = '400';
		planning.pickDue(0, 'in-7');
		planning.go('due-1');
		expect(planning.questions.map((question) => planning.title(question))).toEqual([
			'How should Millie Boyd pay the $1,800?',
			'How much now?',
			'When is the $400 due?',
			'When is the other $1,400 due?'
		]);
		expect(planning.canWait(0)).toBe(false);
		expect(planning.canWait(1)).toBe(true);
		expect(await refusal(planning)).toEqual({ message: 'Select when the other $1,400 is due', targetId: 'form-due-1-later' });
		planning.pickDue(1, 'week-36');
		await planning.next();

		expect(planning.current).toBe('check');
		expect(planning.leftAfterCents).toBe(0);
		expect(planning.sendLabel('Send')).toBe('Send 2 Invoices, $1,800');
		expect(planning.plan.invoices).toEqual([
			{ amountCents: 40_000, due: { dueOn: '2026-11-17' } },
			{ amountCents: 140_000, due: { gestationalWeek: 36 } }
		]);
	});

	it.each([
		{ why: 'the part is all of it', facts: {}, part: '1800' },
		{ why: 'the reader sends one Invoice at a time', facts: { isOwnerOrAdmin: false }, part: '300' }
	])('asks nothing about the rest where $why', ({ facts, part }) => {
		const planning = start({ isEmailed: false, ...facts });
		planning.pickHow('part');
		planning.part = part;

		expect(keys(planning)).toEqual(['how', 'part', 'due-0']);
	});

	it('sends several payments, one of them at a week of pregnancy', async () => {
		const planning = start({ birthDue: '2027-01-20' });
		planning.pickHow('2');
		await planning.next();
		planning.pickDue(0, 'in-7');
		await planning.next();
		planning.pickDue(1, 'week-36');
		await planning.next();
		planning.reminders = ['after'];
		await planning.next();

		expect(rows(planning)).toEqual(['Amount: 2 payments of $900', 'Payment 1 due: Nov 17, week 30', 'Payment 2 due: Dec 23, week 36', 'Reminders: 3 days after, if unpaid']);
		expect(planning.sendLabel('Create')).toBe('Create 2 Invoices, $1,800');
		expect(planning.plan.invoices).toEqual([
			{ amountCents: 90_000, due: { dueOn: '2026-11-17' } },
			{ amountCents: 90_000, due: { gestationalWeek: 36 } }
		]);
	});

	it('says None where no reminder was chosen', async () => {
		const planning = start({ leftCents: undefined });
		planning.pickDue(0, 'in-7');
		await planning.next();
		await planning.next();

		expect(rows(planning)).toEqual(['Due: Nov 17', 'Reminders: None']);
		expect(planning.plan.reminders).toEqual([]);
	});

	it('sends how the Practice bills, the first time', async () => {
		const planning = start({ billingMode: undefined });
		planning.mode = 'by_hand';
		await planning.next();

		expect(rows(planning)).toEqual(['Clients pay: By hand']);
		expect(planning.plan.billingMode).toBe('by_hand');
	});
});

describe('InvoicePlanning, an answer it cannot take', () => {
	it('says so for each question, and points at its first field', async () => {
		const planning = start({ billingMode: undefined, birthDue: undefined });
		expect(await refusal(planning)).toEqual({ message: 'Select how this Practice bills Clients', targetId: 'form-mode-stripe' });
		planning.mode = 'stripe';
		await planning.next();
		expect(await refusal(planning)).toEqual({ message: 'Select how Millie Boyd should pay', targetId: 'form-how-all' });
		planning.pickHow('part');
		await planning.next();
		expect(await refusal(planning)).toEqual({ message: 'Enter an amount, like 300', targetId: 'form-part' });
		planning.part = '1800.01';
		expect(await refusal(planning)).toEqual({ message: 'Enter $1,800 or less', targetId: 'form-part' });
		planning.part = '300';
		await planning.next();
		expect(await refusal(planning)).toEqual({ message: 'Select when the $300 is due', targetId: 'form-due-0-in-7' });
		planning.pickDue(0, 'other');
		await planning.next();
		expect(await refusal(planning)).toEqual({ message: 'Enter a date', targetId: 'form-day-0' });
		planning.typeDay(0, '2026-11-09');
		expect(await refusal(planning)).toEqual({ message: 'Enter today or a later date', targetId: 'form-day-0' });
	});

	it('takes no later payment due before an earlier one', async () => {
		const planning = start();
		planning.pickHow('2');
		planning.pickDue(0, 'in-7');
		planning.pickDue(1, 'other');
		planning.typeDay(1, '2026-11-17');
		planning.go('day-1');

		expect(planning.earliestDay(1)).toBe('2026-11-18');
		expect(await refusal(planning)).toMatchObject({ message: 'Enter a date after Nov 17' });
	});

	it('points at the first day offered for a later payment', async () => {
		const planning = start({ billingMode: 'by_hand' });
		planning.pickHow('2');
		planning.pickDue(0, 'in-7');
		planning.go('due-1');

		expect(await refusal(planning)).toMatchObject({ targetId: 'form-due-1-later' });
	});

	it.each([
		{ who: 'an Admin', isOwnerOrAdmin: true, message: 'A Practice Owner has to connect Stripe in Settings before Clients can pay by card', points: { href: settings } },
		{ who: 'a Doula', isOwnerOrAdmin: false, message: 'A Practice Owner has to connect Stripe before Clients can pay by card', points: { targetId: 'form-mode-stripe' } }
	])('takes no card payment before Stripe can, and sends $who to the way out', async ({ isOwnerOrAdmin, message, points }) => {
		const planning = start({ billingMode: undefined, clientsCanPay: false, isOwner: false, isOwnerOrAdmin });
		planning.mode = 'stripe';

		expect(await refusal(planning)).toEqual({ message, ...points });
		planning.mode = 'by_hand';
		await planning.next();
		expect(planning.current).toBe('how');
	});
});

describe('InvoicePlanning, an Invoice for the hours worked', () => {
	it('looks at the hours first, then asks for what they come to', async () => {
		const { planning } = await worked();
		expect(keys(planning)).toEqual(['hours', 'how', 'due-0', 'remind']);
		expect(planning.title(planning.question!)).toBe('Which hours?');
		await planning.next();

		expect(rows(planning)).toEqual(['Hours: 1 Visit, 4 hours']);
		expect(planning.title(planning.question!)).toBe('How should Millie Boyd pay the $140?');
		expect(planning.howOptions.map(({ label }) => label)).toEqual(['All at once', 'Another amount']);
		planning.pickHow('all');
		planning.pickDue(0, 'in-7');
		expect(planning.plan).toMatchObject({
			invoices: [{ amountCents: 14_000 }],
			hours: { visits: [{ visitId: 'v1', kind: 'daytime', minutes: 240 }] }
		});
	});

	it('shows the hours of new days before it takes them', async () => {
		const { planning, loadHours } = await worked();
		planning.toggleDays();
		planning.fill!.from = '2026-11-01';
		await planning.next();

		expect(loadHours).toHaveBeenLastCalledWith({ from: '2026-11-01', to: undefined });
		expect(planning.errors).toEqual([{ message: 'The dates changed. Check the hours and continue.' }]);
		expect(planning.fieldError).toBeUndefined();
		await planning.next();
		expect(planning.current).toBe('how');
	});

	it('stays on days that are refused, saying nothing of its own', async () => {
		const { planning, loadHours } = await worked();
		loadHours.mockRejectedValue(new RefusalError('x', { from: 'Bad first day' }));
		planning.fill!.from = '2026-12-01';
		await planning.next();

		expect(planning.current).toBe('hours');
		expect(planning.errors).toEqual([]);
	});

	it('drops days typed and not shown when they are put away', async () => {
		const { planning } = await worked();
		planning.toggleDays();
		planning.fill!.from = '2026-11-01';
		planning.toggleDays();

		expect(planning.isChoosingDays).toBe(false);
		expect(planning.fill!.from).toBe('');
	});

	it('goes back to the hours, read again, where they changed under it', async () => {
		const { planning, loadHours } = await worked();
		await planning.next();
		planning.pickHow('all');
		loadHours.mockResolvedValue({ ...hours, amountCents: 7000, hoursCents: 7000 });

		await planning.refused(new RefusalError('The hours changed.', undefined, 409, HOURS_CHANGED));

		expect(planning.current).toBe('hours');
		expect(planning.errors).toEqual([{ message: 'The hours changed.' }]);
		expect(planning.totalCents).toBe(7000);
	});
});

describe('InvoicePlanning, a send the BFF refuses', () => {
	it.each([
		{ field: 'amountCents', how: 'all' as const, key: 'how' },
		{ field: 'amountCents', how: 'part' as const, key: 'part' },
		{ field: 'dueOn', how: 'all' as const, key: 'due-0' },
		{ field: 'gestationalWeek', how: 'all' as const, key: 'due-0' },
		{ field: 'parts[1].dueOn', how: '2' as const, key: 'due-1' }
	])('goes to the question that $field is about', async ({ field, how, key }) => {
		const planning = start();
		planning.pickHow(how);
		planning.go('check');

		await planning.refused(new RefusalError('x', { [field]: 'Not that one' }));

		expect(planning.current).toBe(key);
		expect(planning.fieldError).toBe('Not that one');
	});

	it.each([
		{ why: 'names no field', cause: new RefusalError('This Contract is not signed.'), said: 'This Contract is not signed.' },
		{ why: 'names a field that no question asks', cause: new RefusalError('Not today.', { 'odd-field': 'x' }), said: 'Not today.' },
		{ why: 'names how the Practice bills once that is settled', cause: new RefusalError('Refused.', { billingMode: 'x' }), said: 'Refused.' },
		{ why: 'never got there', cause: new TypeError('Failed to fetch'), said: CONNECTION_PROBLEM },
		{ why: 'says nothing', cause: 'boom', said: "We couldn't send the Invoice. Try again." }
	])('stays on the check where it $why', async ({ cause, said }) => {
		const planning = start();
		planning.go('check');

		await planning.refused(cause);

		expect(planning.current).toBe('check');
		expect(planning.errors).toEqual([{ message: said }]);
		expect(planning.fieldError).toBeUndefined();
	});
});

describe('InvoicePlanning, kept through a reload', () => {
	it('takes its answers back and opens where it was left', () => {
		const planning = start();
		planning.pickHow('2');
		planning.pickDue(0, 'in-7');
		planning.go('due-1');
		const again = start();

		again.restore(planning.answers);

		expect(again.answers).toEqual(planning.answers);
		expect(rows(again)).toEqual(['Amount: 2 payments of $900', 'Payment 1 due: Nov 17']);
	});

	it('opens at the check it was left on', () => {
		const planning = start();
		planning.go('check');
		const again = start();
		again.restore(planning.answers);

		expect(again.current).toBe('check');
	});

	it('starts over at a question that is no longer asked, and at the hours', () => {
		const answers = { ...start().answers, current: 'mode' };
		const again = start();
		again.restore(answers);
		expect(again.current).toBe('how');

		const byHours = start({ loadHours: vi.fn().mockResolvedValue(hours) });
		byHours.restore({ ...answers, current: 'check' });
		expect(byHours.current).toBe('hours');
	});
});
