import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import type { PayerOffer, PayerPeriod } from '#lib/engagementPayer.js';
import PayerSection from './PayerSection.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { question } from '#testing/question.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const open: PayerPeriod = { id: 'p-2', kind: 'medicaid_ffs', jurisdiction: 'NY', plan: 'medicaid-ny', planName: 'New York Medicaid', memberId: 'AB12345C', sex: 'F', effectiveFrom: '2027-03-01', confirmed: false };
const ended: PayerPeriod = { id: 'p-1', kind: 'commercial', memberId: 'X9', sex: 'F', effectiveFrom: '2027-01-01', effectiveTo: '2027-02-28', confirmed: false };
const offer: PayerOffer = { kind: 'medicaid_ffs', jurisdiction: 'NY', plan: 'medicaid-ny', planName: 'New York Medicaid', memberId: 'ZZ99999Z', sex: 'F' };

interface Setup {
	items?: PayerPeriod[];
	offer?: PayerOffer;
	canWrite?: boolean;
	isBillingOn?: boolean;
	respond?: (path: string, init?: RequestInit) => Response | undefined;
	onChanged?: () => void;
}

async function setup({ items = [], offer: offered, canWrite = true, isBillingOn = true, respond, onChanged }: Setup = {}) {
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		const custom = respond?.(path, init);
		if (custom) return custom;
		if (path.endsWith('/payer-offer')) return jsonResponse(offered ? { offer: offered } : {});
		return jsonResponse({ items });
	});
	await render(PayerSection, { practiceId: 'practice-1', engagementId: 'engagement-1', canWrite, isBillingOn, today: '2027-04-01', timeZone: 'America/New_York', onChanged });
}

const writes = () => apiFetchWithSession.mock.calls.filter(([, init]) => init?.method === 'POST');

async function enterDate(month: string, day: string, year: string) {
	await page.getByLabelText('Month').fill(month);
	await page.getByLabelText('Day').fill(day);
	await page.getByLabelText('Year').fill(year);
}

describe('The Payer section of an Engagement (#3466)', () => {
	it('says private pay when no Payer is recorded', async () => {
		await setup();

		await expect.element(page.getByText('Private pay', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Record who pays' })).toBeVisible();
	});

	it('lists the Payers newest first, and offers to end only the one with no end', async () => {
		await setup({ items: [ended, open] });

		await expect.element(page.getByText('From Mar 1, 2027')).toBeVisible();
		await expect.element(page.getByText('Jan 1, 2027 to Feb 28, 2027')).toBeVisible();
		const names = page.getByRole('listitem').all().map((row) => row.element().querySelector('.what')?.textContent);
		expect(names).toEqual(['New York Medicaid', 'Commercial insurance']);
		expect(page.getByRole('button', { name: 'End New York Medicaid' }).elements()).toHaveLength(1);
		expect(page.getByRole('button', { name: 'End Commercial insurance' }).elements()).toHaveLength(0);
		await expect.element(page.getByRole('button', { name: 'Change who pays' })).toBeVisible();
	});

	it('never shows a member ID in the list', async () => {
		await setup({ items: [open] });

		await expect.element(page.getByText('From Mar 1, 2027')).toBeVisible();
		expect(page.getByText('AB12345C').elements()).toHaveLength(0);
	});

	it('draws no way to write for someone who may not', async () => {
		await setup({ items: [open], canWrite: false });

		await expect.element(page.getByText('From Mar 1, 2027')).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('says when who pays could not be loaded', async () => {
		let isDown = true;
		await setup({ respond: () => (isDown ? jsonResponse({ code: 'INTERNAL', message: 'Something broke' }, 500) : undefined) });

		await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't load who pays.");

		isDown = false;
		await page.getByRole('button', { name: 'Try again' }).click();

		await expect.element(page.getByText('Private pay', { exact: true })).toBeVisible();
	});

	it('records a Payer from a date, and tells the screen so what depends on it reads again (#3579)', async () => {
		const onChanged = vi.fn();
		await setup({
			onChanged,
			respond: (path, init) => (init?.method === 'POST' ? jsonResponse({ ...open, effectiveFrom: '2027-04-23' }, 201) : undefined)
		});

		expect(onChanged).not.toHaveBeenCalled();
		await page.getByRole('button', { name: 'Record who pays' }).click();
		await page.getByRole('radio', { name: 'Medicaid', exact: true }).click();
		await question('State').choose('NY');
		await page.getByLabelText('Member ID').fill('AB12345C');
		await page.getByRole('radio', { name: 'Female' }).click();
		await enterDate('4', '23', '2027');
		await page.getByRole('button', { name: 'Record who pays' }).click();

		await expect.element(page.getByText('New York Medicaid recorded from Apr 23, 2027.')).toBeVisible();
		const [path, init] = defined(writes()[0]);
		expect(path).toBe('/api/practices/practice-1/engagements/engagement-1/payer-periods');
		expect(sentJson(init)).toEqual({ kind: 'medicaid_ffs', jurisdiction: 'NY', plan: '', memberId: 'AB12345C', sex: 'F', effectiveFrom: '2027-04-23' });
		expect(onChanged).toHaveBeenCalledTimes(1);
	});

	it.each([
		['Record who pays', {}],
		['Change who pays', { items: [open] }],
		['End New York Medicaid', { items: [open] }],
		['Use these details', { offer }]
	] as const)('moves focus into the form %s opens, and back on Cancel (#4547)', async (name, options) => {
		await setup(options as Setup);
		const opener = page.getByRole('button', { name });
		await opener.click();
		const heading = page.getByRole('heading', { level: 3 });
		await expect.element(heading).toHaveFocus();

		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(heading).not.toBeInTheDocument();
		await expect.element(opener).toHaveFocus();
	});

	it('puts focus on what was saved', async () => {
		await setup({
			items: [open],
			respond: (path, init) => (init?.method === 'POST' ? jsonResponse({ ...open, effectiveTo: '2027-04-23' }) : undefined)
		});
		await page.getByRole('button', { name: 'End New York Medicaid' }).click();
		await enterDate('4', '23', '2027');
		await page.getByRole('button', { name: 'End New York Medicaid' }).click();

		await expect.element(page.getByText('New York Medicaid ends on Apr 23, 2027.')).toHaveFocus();
	});

	it('names a date that is not a date without asking the server', async () => {
		await setup();

		await page.getByRole('button', { name: 'Record who pays' }).click();
		await page.getByRole('radio', { name: 'Private pay' }).click();
		await enterDate('13', '40', '2027');
		await page.getByRole('button', { name: 'Record who pays' }).click();

		await expect.element(page.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
		expect(writes()).toHaveLength(0);
	});

	it("shows the server's refusal on the field it names", async () => {
		await setup({
			respond: (path, init) =>
				init?.method === 'POST'
					? jsonResponse({ code: 'INVALID_ARGUMENT', message: 'Check the Payer and try again', details: { memberId: 'Enter the member ID exactly as the payer writes it' } }, 400)
					: undefined
		});

		await page.getByRole('button', { name: 'Record who pays' }).click();
		await page.getByRole('radio', { name: 'TRICARE' }).click();
		await enterDate('4', '23', '2027');
		await page.getByRole('button', { name: 'Record who pays' }).click();

		await expect.element(page.getByRole('link', { name: 'Enter the member ID exactly as the payer writes it' })).toBeVisible();
		await expect.element(page.getByLabelText('Member ID')).toHaveAttribute('aria-invalid', 'true');
	});

	it('says an overlap in a sentence', async () => {
		await setup({
			respond: (path, init) =>
				init?.method === 'POST' ? jsonResponse({ code: 'CONFLICT', message: 'Another Payer already covers some of those dates. Change it from a later date, or end it first.' }, 409) : undefined
		});

		await page.getByRole('button', { name: 'Record who pays' }).click();
		await page.getByRole('radio', { name: 'Private pay' }).click();
		await enterDate('4', '23', '2027');
		await page.getByRole('button', { name: 'Record who pays' }).click();

		await expect.element(page.getByText('Another Payer already covers some of those dates.', { exact: false })).toBeVisible();
	});

	it('changes who pays from a date when one Payer is open', async () => {
		await setup({ items: [open], respond: (path, init) => (init?.method === 'POST' ? jsonResponse(open, 201) : undefined) });

		await page.getByRole('button', { name: 'Change who pays' }).click();
		await expect.element(page.getByText('The Payer now recorded ends the day before.', { exact: false })).toBeVisible();
	});

	it('offers the Client’s earlier Payer and copies nothing until it is taken', async () => {
		await setup({ offer });

		await expect.element(page.getByText('This Client was paid by New York Medicaid for earlier care, with a member ID on file.')).toBeVisible();
		expect(page.getByText('ZZ99999Z').elements()).toHaveLength(0);
		expect(writes()).toHaveLength(0);

		await page.getByRole('button', { name: 'Use these details' }).click();

		await expect.element(page.getByLabelText('Member ID')).toHaveValue('ZZ99999Z');
		await expect.element(page.getByRole('radio', { name: 'Medicaid', exact: true })).toBeChecked();
		expect(writes()).toHaveLength(0);
	});

	it('ends a Payer on its last day, and tells the screen', async () => {
		const onChanged = vi.fn();
		await setup({
			onChanged,
			items: [open],
			respond: (path, init) => (init?.method === 'POST' ? jsonResponse({ ...open, effectiveTo: '2027-06-30' }) : undefined)
		});

		await page.getByRole('button', { name: 'End New York Medicaid' }).click();
		await enterDate('6', '30', '2027');
		await page.getByRole('button', { name: 'End New York Medicaid' }).click();

		await expect.element(page.getByText('New York Medicaid ends on Jun 30, 2027.')).toBeVisible();
		const [path, init] = defined(writes()[0]);
		expect(path).toBe('/api/practices/practice-1/engagements/engagement-1/payer-periods/p-2/end');
		expect(sentJson(init)).toEqual({ effectiveTo: '2027-06-30' });
		await vi.waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
	});

	it('asks for the last day when it is left blank', async () => {
		await setup({ items: [open] });

		await page.getByRole('button', { name: 'End New York Medicaid' }).click();
		await page.getByRole('button', { name: 'End New York Medicaid' }).click();

		await expect.element(page.getByRole('link', { name: 'Enter the last day this Payer covers' })).toBeVisible();
		expect(writes()).toHaveLength(0);
	});

	it('closes a form on Cancel', async () => {
		await setup();

		await page.getByRole('button', { name: 'Record who pays' }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(page.getByRole('button', { name: 'Record who pays' })).toBeVisible();
		expect(page.getByLabelText('Month').elements()).toHaveLength(0);
	});

	describe('Eligibility', () => {
		const checkUrl = '/api/practices/practice-1/engagements/engagement-1/payer-periods/p-2/eligibility-check';

		it('says not confirmed until a check has confirmed it, and when it was', async () => {
			await setup({ items: [open, { ...ended, id: 'p-0', kind: 'tricare', effectiveFrom: '2026-01-01', confirmedAt: new Date().toISOString(), confirmed: true }] });

			await expect.element(page.getByText('Not confirmed')).toBeVisible();
			await expect.element(page.getByText('Confirmed today')).toBeVisible();
		});

		it('draws no confirmation for a kind no check applies to', async () => {
			await setup({ items: [ended] });

			await expect.element(page.getByText('Commercial insurance')).toBeVisible();
			expect(page.getByText('Not confirmed').elements()).toHaveLength(0);
			expect(page.getByRole('button', { name: 'Check eligibility' }).elements()).toHaveLength(0);
		});

		it('says when the check opens for a Payer that starts in a later month, and offers none (#3887)', async () => {
			await setup({ items: [{ ...open, effectiveFrom: '2027-05-15', checkOpensOn: '2027-05-01' }] });

			await expect.element(page.getByRole('status').getByText('Eligibility check opens May 1, 2027')).toBeVisible();
			expect(page.getByRole('button', { name: 'Check eligibility' }).elements()).toHaveLength(0);
			expect(page.getByText('Check the details', { exact: false }).elements()).toHaveLength(0);
		});

		it('offers a check on a Payer that starts later this month, and none on one that has ended', async () => {
			await setup({ items: [{ ...open, id: 'p-1', effectiveTo: '2027-03-15' }, { ...open, effectiveFrom: '2027-04-20' }] });

			await expect.element(page.getByText('From Apr 20, 2027')).toBeVisible();
			expect(page.getByRole('button', { name: 'Check eligibility' }).elements()).toHaveLength(1);
		});

		it('shows the answer in plain words, with the plan and its dates, after a check', async () => {
			await setup({
				items: [open],
				respond: (path) =>
					path === checkUrl
						? jsonResponse({
								...open,
								confirmed: true,
								confirmedAt: new Date().toISOString(),
								lastCheck: { outcome: 'covered', message: 'Covered by Healthfirst on Apr 1, 2027.', planName: 'Healthfirst', coverageFrom: '2027-01-01', coverageThrough: '2027-12-31' }
							})
						: undefined
			});

			await page.getByRole('button', { name: 'Check eligibility' }).click();

			await expect.element(page.getByRole('status').getByText('Covered by Healthfirst on Apr 1, 2027.')).toBeVisible();
			await expect.element(page.getByText('Plan: Healthfirst')).toBeVisible();
			await expect.element(page.getByText('Payer says Jan 1, 2027 to Dec 31, 2027')).toBeVisible();
			await expect.element(page.getByText('Confirmed today')).toBeVisible();
			expect(writes()[0]?.[0]).toBe(checkUrl);
		});

		it('keeps a Payer the payer does not cover marked not confirmed, and offers to end it', async () => {
			await setup({
				items: [open],
				respond: (path) =>
					path === checkUrl
						? jsonResponse({ ...open, lastCheck: { outcome: 'not_covered', message: "The payer says the Client isn't covered on Apr 1, 2027. End this Payer if it is wrong." } })
						: undefined
			});

			await page.getByRole('button', { name: 'Check eligibility' }).click();

			await expect.element(page.getByText("The payer says the Client isn't covered", { exact: false })).toBeVisible();
			await expect.element(page.getByText('Not confirmed')).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'End New York Medicaid' })).toBeVisible();
		});

		it('shows a refused check as an error with its message', async () => {
			await setup({
				items: [open],
				respond: (path) =>
					path === checkUrl
						? jsonResponse({ code: 'CLAIMS_AGREEMENT_REQUIRED', message: 'The business associate agreement has not been accepted. Accept it in Claims in Settings' }, 409)
						: undefined
			});

			await page.getByRole('button', { name: 'Check eligibility' }).click();

			await expect.element(page.getByRole('alert').getByText('The business associate agreement has not been accepted', { exact: false })).toBeVisible();
		});

		it('shows the check that ran when a Payer was recorded', async () => {
			let isRecorded = false;
			await setup({
				respond: (path, init) => {
					if (init?.method === 'POST') {
						isRecorded = true;
						return jsonResponse({ ...open, lastCheck: { outcome: 'failed', reason: 'timeout', message: "The payer didn't answer in time. Check again in a few minutes." } }, 201);
					}
					return isRecorded && !path.endsWith('/payer-offer') ? jsonResponse({ items: [open] }) : undefined;
				}
			});

			await page.getByRole('button', { name: 'Record who pays' }).click();
			await page.getByRole('radio', { name: 'Private pay' }).click();
			await enterDate('4', '1', '2027');
			await page.getByRole('button', { name: 'Record who pays' }).click();

			await expect.element(page.getByText("The payer didn't answer in time. Check again in a few minutes.")).toBeVisible();
		});
	});

	it('says nothing of a check with Medicaid billing off, before or after a Medicaid Payer is recorded (#4608)', async () => {
		await setup({
			items: [{ ...open, checkOpensOn: '2027-04-01' }],
			isBillingOn: false
		});

		await expect.element(page.getByText('From Mar 1, 2027')).toBeVisible();
		await page.getByRole('button', { name: 'Change who pays' }).click();
		await expect.element(page.getByLabelText('Medicaid Managed Care')).toBeVisible();
		for (const words of [/Not confirmed/, /Eligibility/, /eligibility/, /The check names the plan/]) {
			expect(page.getByText(words).elements()).toHaveLength(0);
		}
	});
});
