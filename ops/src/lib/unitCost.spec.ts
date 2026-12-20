/* eslint-disable unicorn/no-null -- a figure with nothing to divide by is null in what doula-ops answers */
import { describe, expect, it, vi } from 'vitest';
import {
	amountCents,
	COST_AMOUNT_FIELD,
	COST_KIND_TARGET,
	COST_NOTE_FIELD,
	COST_VENDOR_FIELD,
	costLineErrors,
	DASH,
	engagements,
	kindLabel,
	perEngagement,
	readUnitCost,
	sendCostLine,
	practiceTotal,
	sourceLabel,
	withoutLabel,
	type CostLineAnswers
} from './unitCost.ts';

function answering(status: number, body?: unknown) {
	return vi.fn<typeof fetch>(async () => new Response(body === undefined ? undefined : JSON.stringify(body), { status }));
}

const line = (vendor: string, kind: 'platform' | 'overhead', cents: number | null) =>
	({ vendor, kind, source: 'measured', amountCents: cents, note: '', enteredBy: null, enteredAt: null }) as const;

const practice = (isTesting: boolean) => ({
	id: 'p',
	name: 'P',
	forTesting: isTesting,
	creditsSpent: 1,
	eligibilityChecks: 2,
	claimSubmissions: 3,
	eras: 5,
	emailsSent: 4,
	stripeFeeCents: 0,
	stripeFeeEstimatedCredits: 0,
	stediCents: 0,
	emailCents: 0,
	marginalCents: 5,
	marginalPerEngagementCents: 5
});

const answers: CostLineAnswers = { month: '2026-10', vendor: 'Example Mail', kind: 'platform', amount: '1,234.50', note: 'Invoice 41' };

describe('amountCents', () => {
	it('reads dollars as typed into whole cents', () => {
		expect(amountCents('12')).toBe(1200);
		expect(amountCents('12.5')).toBe(1250);
		expect(amountCents('12.05')).toBe(1205);
		expect(amountCents(' $1,234.56 ')).toBe(123_456);
		expect(amountCents('0')).toBe(0);
	});

	it('refuses what is not an amount', () => {
		for (const input of ['', 'abc', '12.345', '-5', '1,23', '1.2.3', '12 dollars']) {
			expect(amountCents(input)).toBeUndefined();
		}
	});
});

describe('costLineErrors', () => {
	it('takes a complete line', () => {
		expect(costLineErrors(answers)).toEqual([]);
	});

	it('asks for each missing answer beside its field', () => {
		expect(costLineErrors({ month: '2026-10', vendor: ' ', kind: undefined, amount: '', note: '' })).toEqual([
			{ message: 'Enter the vendor', targetId: COST_VENDOR_FIELD },
			{ message: 'Select Platform or Overhead', targetId: COST_KIND_TARGET },
			{ message: 'Enter the amount', targetId: COST_AMOUNT_FIELD }
		]);
	});

	it('refuses an amount that is not dollars, a long vendor and a long note', () => {
		expect(
			costLineErrors({ ...answers, vendor: 'v'.repeat(81), amount: 'twelve', note: 'n'.repeat(501) })
		).toEqual([
			{ message: 'Enter a vendor of 80 characters or fewer', targetId: COST_VENDOR_FIELD },
			{ message: 'Enter the amount in dollars, like 1,234.56', targetId: COST_AMOUNT_FIELD },
			{ message: 'Enter a note of 500 characters or fewer', targetId: COST_NOTE_FIELD }
		]);
	});
});

describe('how a figure is worded', () => {
	it('names a source, or two', () => {
		expect(sourceLabel(['measured'])).toBe('Measured');
		expect(sourceLabel(['measured', 'entered', 'measured'])).toBe('Measured and entered');
		expect(sourceLabel(['measured', 'estimated', 'entered'])).toBe('Measured, estimated and entered');
	});

	it('names the Platform lines a total is without', () => {
		expect(withoutLabel([line('GCP', 'platform', 1), line('Stripe', 'platform', 2)])).toBe('');
		expect(withoutLabel([line('GCP', 'platform', null), line('Stripe', 'platform', 2)])).toBe('Without GCP');
		expect(withoutLabel([line('GCP', 'platform', null), line('Stripe', 'platform', null), line('Rent', 'overhead', null)])).toBe(
			'Without GCP and Stripe'
		);
	});

	it('adds up the Practices not for testing', () => {
		expect(practiceTotal([practice(false), practice(false), practice(true)])).toEqual({
			eligibilityChecks: 4,
			claimSubmissions: 6,
			eras: 10,
			emailsSent: 8
		});
	});

	it('counts Engagements and labels a kind', () => {
		expect(engagements(1)).toBe('1 Engagement');
		expect(engagements(0)).toBe('0 Engagements');
		expect(kindLabel('overhead')).toBe('Overhead');
	});

	it('shows a dash for a figure with nothing to divide by', () => {
		expect(perEngagement(null)).toBe(DASH);
		expect(perEngagement(1333)).toBe('$13.33');
	});
});

describe('the fetch it is given by default', () => {
	it('is the page’s own fetch, for a read and for an entering', async () => {
		const fetcher = answering(200, { month: '2026-10' });
		vi.stubGlobal('fetch', fetcher);

		await readUnitCost(undefined);
		await sendCostLine(answers, 'key-1');

		expect(fetcher).toHaveBeenCalledTimes(2);
		vi.unstubAllGlobals();
	});
});

describe('readUnitCost', () => {
	it('reads the last closed month when none is named', async () => {
		const fetcher = answering(200, { month: '2026-10' });

		expect(await readUnitCost(undefined, fetcher)).toEqual({ kind: 'ok', value: { month: '2026-10' } });
		expect(fetcher).toHaveBeenCalledWith('/api/costs/unit', { credentials: 'include' });
	});

	it('asks for the month named', async () => {
		const fetcher = answering(200, { month: '2026-09' });

		await readUnitCost('2026-09', fetcher);

		expect(fetcher).toHaveBeenCalledWith('/api/costs/unit?month=2026-09', { credentials: 'include' });
	});

	it('says why a read is refused, and when the session is gone', async () => {
		expect(await readUnitCost('2026-11', answering(400, { code: 'INVALID_ARGUMENT', message: 'Choose a month that has ended.' }))).toEqual({
			kind: 'refused',
			errors: [{ message: 'Choose a month that has ended.' }]
		});
		expect(await readUnitCost(undefined, answering(401, { code: 'UNAUTHORIZED', message: 'Sign in.' }))).toEqual({ kind: 'signed-out' });
	});
});

describe('sendCostLine', () => {
	it('sends the line with its amount in cents under its key', async () => {
		const entered = { ...answers, source: 'entered', amountCents: 123_450, enteredBy: 'Mark Goho', enteredAt: '2026-11-02T14:00:00Z' };
		const fetcher = answering(200, entered);

		expect(await sendCostLine(answers, 'key-1', fetcher)).toEqual({ kind: 'ok', value: entered });
		expect(fetcher).toHaveBeenCalledWith('/api/costs/lines', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
			body: '{"month":"2026-10","vendor":"Example Mail","kind":"platform","amountCents":123450,"note":"Invoice 41"}'
		});
	});

	it('puts a refused field beside its control', async () => {
		const refusal = {
			code: 'INVALID_ARGUMENT',
			message: 'Check the line and send it again.',
			details: { vendor: 'GCP’s cost comes from the billing export, so it is not entered.' }
		};

		expect(await sendCostLine(answers, 'key-1', answering(400, refusal))).toEqual({
			kind: 'refused',
			errors: [{ message: refusal.details.vendor, targetId: COST_VENDOR_FIELD }]
		});
	});

	it('asks for the code again when doula-ops does', async () => {
		const fetcher = answering(403, { code: 'SECOND_FACTOR_REQUIRED', message: 'Enter a new code.' });

		expect(await sendCostLine(answers, 'key-1', fetcher)).toEqual({ kind: 'step-up' });
	});
});
