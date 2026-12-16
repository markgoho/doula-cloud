/* eslint-disable unicorn/no-null -- doula-ops answers a null amount for a line it could not read */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import UnitCost from './UnitCost.svelte';

function answering(status: number, body: unknown) {
	return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

const gcp = { vendor: 'GCP', kind: 'platform', source: 'measured', amountCents: 3000, note: '', enteredBy: null, enteredAt: null };
const mail = {
	vendor: 'Example Mail',
	kind: 'platform',
	source: 'entered',
	amountCents: 1500,
	note: 'Invoice 41',
	enteredBy: 'Mark Goho',
	enteredAt: '2026-11-02T14:00:00Z'
};
const registrar = { ...mail, vendor: 'Example Registrar', kind: 'overhead', amountCents: 600, note: '' };

const stripe = { ...gcp, vendor: 'Stripe', amountCents: 250 };
const stedi = { ...gcp, vendor: 'Stedi', source: 'estimated', amountCents: 150, note: '3 checks, 2 claims, 1 ERAs' };
const rooted = {
	id: 'p1',
	name: 'Rooted Birth Collective',
	forTesting: false,
	creditsSpent: 3,
	eligibilityChecks: 3,
	claimSubmissions: 2,
	eras: 1,
	emailsSent: 4,
	marginalCents: 150,
	marginalPerEngagementCents: 50
};
const proof = {
	...rooted,
	id: 'p2',
	name: 'Proof Practice',
	forTesting: true,
	creditsSpent: 0,
	marginalCents: 40,
	marginalPerEngagementCents: null
};

const october = {
	month: '2026-10',
	months: ['2026-10', '2026-09'],
	engagements: { creditsSpent: 3, granted: 1 },
	revenueCents: 4000,
	lines: [gcp, mail, registrar],
	totals: { platformCents: 4500, overheadCents: 600, platformComplete: true, marginalCents: 150 },
	perEngagement: { revenueCents: 1333, platformCents: 1500, overheadCents: 200, marginalCents: 50 },
	practices: [rooted, proof]
};

beforeEach(async () => {
	await page.viewport(1440, 900);
});

describe('UnitCost', () => {
	it('shows the month’s Engagements, revenue and cost lines', async () => {
		const fetcher = answering(200, october);

		await render(UnitCost, { month: undefined, fetcher, onsignedout: vi.fn() });

		const engagements = page.getByRole('table', { name: 'Engagements in October 2026' });
		await expect.element(engagements.getByRole('row', { name: 'Engagements 3 Measured' })).toBeVisible();
		await expect.element(engagements.getByRole('row', { name: 'Drew a granted Credit 1 Measured' })).toBeVisible();
		await expect.element(engagements.getByRole('row', { name: 'Revenue $40.00 Measured' })).toBeVisible();
		const lines = page.getByRole('table', { name: 'Cost lines in October 2026' });
		await expect.element(lines.getByRole('row', { name: 'GCP Platform $30.00 Measured' })).toBeVisible();
		await expect.element(lines.getByRole('row', { name: 'Example Mail Mark Goho, November 2, 2026 Invoice 41 Platform $15.00 Entered' })).toBeVisible();
		await expect.element(lines.getByRole('row', { name: 'Example Registrar Mark Goho, November 2, 2026 Overhead $6.00 Entered' })).toBeVisible();
		await expect.element(lines.getByRole('row', { name: 'Platform total $45.00' })).toBeVisible();
		await expect.element(lines.getByRole('row', { name: 'Overhead total $6.00' })).toBeVisible();
		expect(fetcher).toHaveBeenCalledWith('/api/costs/unit', { credentials: 'include' });
	});

	it('shows each per-Engagement figure with its denominator and how it was come by', async () => {
		await render(UnitCost, { month: undefined, fetcher: answering(200, october), onsignedout: vi.fn() });

		const figures = page.getByRole('table', { name: 'Per Engagement in October 2026' });
		await expect.element(figures.getByRole('row', { name: 'Revenue $13.33 3 Engagements Measured' })).toBeVisible();
		await expect.element(figures.getByRole('row', { name: 'Fully loaded $15.00 3 Engagements Measured and entered' })).toBeVisible();
		await expect.element(figures.getByRole('row', { name: 'Overhead $2.00 3 Engagements Entered' })).toBeVisible();
	});

	it('marks Stripe’s own fees measured and Stedi estimated, and says what each Platform figure is made of', async () => {
		const full = { ...october, lines: [gcp, stripe, stedi, mail, registrar] };

		await render(UnitCost, { month: undefined, fetcher: answering(200, full), onsignedout: vi.fn() });

		const lines = page.getByRole('table', { name: 'Cost lines in October 2026' });
		await expect.element(lines.getByRole('row', { name: 'Stripe Platform $2.50 Measured' })).toBeVisible();
		await expect.element(lines.getByRole('row', { name: 'Stedi 3 checks, 2 claims, 1 ERAs Platform $1.50 Estimated' })).toBeVisible();
		const figures = page.getByRole('table', { name: 'Per Engagement in October 2026' });
		await expect.element(figures.getByRole('row', { name: /^Fully loaded .* Measured, estimated and entered$/ })).toBeVisible();
		await expect.element(figures.getByRole('row', { name: 'Marginal $0.50 3 Engagements Estimated' })).toBeVisible();
	});

	it('lists each Practice with its counts, marks one for testing, and totals the rest', async () => {
		await render(UnitCost, { month: undefined, fetcher: answering(200, october), onsignedout: vi.fn() });

		const practices = page.getByRole('table', { name: 'Practices in October 2026' });
		await expect.element(practices.getByRole('row', { name: 'Rooted Birth Collective 3 3 2 1 4 $1.50 $0.50' })).toBeVisible();
		await expect.element(practices.getByRole('row', { name: 'Proof Practice For testing 0 3 2 1 4 $0.40 —' })).toBeVisible();
		await expect.element(practices.getByRole('row', { name: 'Total Not for testing 3 3 2 1 4 $1.50 $0.50' })).toBeVisible();
	});

	it('shows what Stedi charged as Entered, with the estimate beside it', async () => {
		const charged = { ...stedi, source: 'entered', amountCents: 500, estimateCents: 150, enteredBy: 'Mark Goho', enteredAt: '2026-11-02T14:00:00Z', note: '' };
		const full = { ...october, lines: [gcp, charged] };

		await render(UnitCost, { month: undefined, fetcher: answering(200, full), onsignedout: vi.fn() });

		const lines = page.getByRole('table', { name: 'Cost lines in October 2026' });
		await expect.element(lines.getByRole('row', { name: 'Stedi Mark Goho, November 2, 2026 Platform $5.00 Estimated $1.50 Entered' })).toBeVisible();
	});

	it('reads one Engagement in the singular', async () => {
		const one = { ...october, engagements: { creditsSpent: 1, granted: 0 } };

		await render(UnitCost, { month: undefined, fetcher: answering(200, one), onsignedout: vi.fn() });

		await expect.element(page.getByRole('cell', { name: '1 Engagement', exact: true }).first()).toBeVisible();
	});

	it('shows a dash for every per-Engagement figure when no Credit was spent, and still the totals', async () => {
		const none = {
			...october,
			engagements: { creditsSpent: 0, granted: 0 },
			revenueCents: 0,
			perEngagement: { revenueCents: null, platformCents: null, overheadCents: null, marginalCents: null }
		};

		await render(UnitCost, { month: undefined, fetcher: answering(200, none), onsignedout: vi.fn() });

		const figures = page.getByRole('table', { name: 'Per Engagement in October 2026' });
		await expect.element(figures.getByRole('row', { name: 'Revenue — 0 Engagements Measured' })).toBeVisible();
		await expect.element(figures.getByRole('row', { name: 'Fully loaded — 0 Engagements Measured and entered' })).toBeVisible();
		await expect
			.element(page.getByRole('table', { name: 'Cost lines in October 2026' }).getByRole('row', { name: 'Platform total $45.00' }))
			.toBeVisible();
	});

	it('says a line is not connected and that the Platform figure is without it', async () => {
		const down = {
			...october,
			lines: [{ ...gcp, amountCents: null }, mail, registrar],
			totals: { platformCents: 1500, overheadCents: 600, platformComplete: false, marginalCents: 150 },
			perEngagement: { revenueCents: 1333, platformCents: 500, overheadCents: 200, marginalCents: 50 }
		};

		await render(UnitCost, { month: undefined, fetcher: answering(200, down), onsignedout: vi.fn() });

		const lines = page.getByRole('table', { name: 'Cost lines in October 2026' });
		await expect.element(lines.getByRole('row', { name: 'GCP Platform Not connected' })).toBeVisible();
		await expect.element(lines.getByRole('row', { name: 'Platform total $15.00 Without GCP' })).toBeVisible();
		await expect
			.element(page.getByRole('table', { name: 'Per Engagement in October 2026' }).getByRole('row', { name: /^Fully loaded \$5\.00 Without GCP/ }))
			.toBeVisible();
		await expect.element(page.getByRole('table', { name: 'Per Engagement in October 2026' }).getByText('Entered', { exact: true }).first()).toBeVisible();
	});

	it('offers only the closed months, the one shown chosen, and a link to enter a line for it', async () => {
		await render(UnitCost, { month: '2026-10', fetcher: answering(200, october), onsignedout: vi.fn() });

		const picker = page.getByRole('combobox', { name: 'Month' });
		await expect.element(picker).toHaveValue('2026-10');
		await expect.element(picker.getByRole('option')).toHaveLength(2);
		await expect.element(page.getByRole('button', { name: 'Show month' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Enter a cost line' })).toHaveAttribute('href', '/costs/lines?month=2026-10');
	});

	it('says why a refused month is refused and offers the last month that has ended', async () => {
		const refused = { code: 'INVALID_ARGUMENT', message: 'Choose a month that has ended, written as YYYY-MM.' };

		await render(UnitCost, { month: '2026-11', fetcher: answering(400, refused), onsignedout: vi.fn() });

		await expect.element(page.getByText(refused.message)).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Show the last month that has ended' })).toHaveAttribute('href', '/costs');
	});

	it('hands a signed-out operator to the sign-in', async () => {
		const onsignedout = vi.fn();

		await render(UnitCost, { month: undefined, fetcher: answering(401, { code: 'UNAUTHORIZED', message: 'Sign in.' }), onsignedout });

		await expect.poll(() => onsignedout).toHaveBeenCalled();
	});
});
