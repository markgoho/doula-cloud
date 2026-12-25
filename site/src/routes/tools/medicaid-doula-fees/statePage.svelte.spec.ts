import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { hasCalculator, statePage, statePath, type StateFees } from '#lib/medicaidFees.js';
import { STATE_FEES } from '#lib/medicaidFeeStates.js';
import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
import PlainPage from './[state]/+page.svelte';
import CalculatorPage from './[state=calculator]/+page.svelte';
import type { StateData } from './stateData.js';

interface Bill {
	id: number;
	number: string;
	title: string;
	stage: 'introduced' | 'law';
	path: string;
	isOpen: boolean;
	isAboutMedicaid: boolean;
}

const newYork = STATE_FEES.find((fees) => fees.code === 'NY') as StateFees;

function renderState(fees: StateFees, bills: Bill[] = [], legislationPath?: string, hasBillData = true) {
	const data: StateData = { fees, page: statePage(fees), bills, hasBillData, legislationPath, paying: ['NY', 'NJ', 'DC'] };
	const properties = { data, params: { state: statePath(fees.code).split('/').at(-1) } } as never;
	return render(hasCalculator(fees) ? CalculatorPage : PlainPage, properties);
}

const quiet: StateFees = {
	code: 'WY',
	status: 'no-benefit',
	intro: ["Wyoming Medicaid doesn't pay doulas."],
	regions: [{ id: 'all', label: 'Rate' }],
	services: [],
	findLegislator: { url: 'https://wyoleg.gov/Legislators', name: 'the Wyoming Legislature' },
	sources: [{ url: 'https://wyoleg.gov/', title: 'A report', checked: '2026-12-12' }],
	updated: '2026-12-12'
};

const openBill: Bill = {
	id: 1,
	number: 'HB 12',
	title: 'Provides Medicaid coverage for doula services.',
	stage: 'introduced',
	path: '/doula-legislation/wyoming/hb-12-2026',
	isOpen: true,
	isAboutMedicaid: true
};

describe('/tools/medicaid-doula-fees/new-york (#3086, #3326)', () => {
	it('is indexable, and its sources carry a check date and the utm pair', async () => {
		await renderState(newYork);
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'How much New York Medicaid pays a doula' }))
			.toBeVisible();
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
		expect(newYork.sources).toHaveLength(5);
		for (const source of newYork.sources) {
			expect(source.checked).toBe('2026-12-10');
			expect(source.url).toContain('utm_source=doula.cloud&utm_medium=referral');
		}
		await expect.element(testPage.getByRole('link', { name: /Doula fee schedule/ })).toBeVisible();
	});

	it('sends a New York doula to the Medicaid billing page', async () => {
		await renderState(newYork);
		await expect
			.element(testPage.getByRole('link', { name: 'Medicaid billing for New York doulas' }))
			.toHaveAttribute('href', '/doula-medicaid-billing');
	});

	it('asks a doula in another state to say so, and does not say DoulaCloud leaves Medicaid out', async () => {
		await renderState(quiet);
		await expect.element(testPage.getByText('If you want it for Wyoming, tell me at', { exact: false })).toBeVisible();
		expect(document.body.textContent).not.toContain("doesn't bill Medicaid");
	});

	it('prints the rate table from the typed module', async () => {
		await renderState(newYork);
		const table = testPage.getByRole('table');
		await expect.element(table).toBeVisible();
		for (const amount of ['$93.75', '$84.37', '$750.00', '$675.00', '$1,500.00', '$1,349.96']) {
			await expect.element(table.getByText(amount)).toBeVisible();
		}
		await expect.element(table.getByText('Fee-for-service rates in effect since March 1, 2024')).toBeVisible();
	});

	it('says the figures are the fee-for-service schedule and a plan may differ', async () => {
		await renderState(newYork);
		await expect.element(testPage.getByText(/Since April 1, 2025/)).toBeVisible();
		await expect.element(testPage.getByText(/so that rate may be different/)).toBeVisible();
	});

	it('keeps the five boroughs wording the founder chose', async () => {
		await renderState(newYork);
		const text = document.body.textContent.replaceAll(/\s+/g, ' ');
		expect(text).toContain(
			'New York City means the five boroughs, which are the Bronx, Brooklyn (Kings County), Manhattan (New York County), Queens and Staten Island (Richmond County).'
		);
		expect(text).toContain("The state's Medicaid maternal and child health policy team told me the ZIP code of the person on Medicaid decides the rate.");
		expect(text).not.toContain('Ask eMedNY');
	});

	it('asks for nothing before the result: the one form, the waitlist, comes after the calculator', async () => {
		await renderState(newYork);
		await expect.element(testPage.getByLabelText('Perinatal visits')).toBeVisible();
		const forms = [...document.querySelectorAll('form')];
		expect(forms).toHaveLength(1);
		expect(forms[0]?.getAttribute('action')).toBe(WAITLIST_FORM_ACTION);
		const calculator = document.querySelector('#fee-perinatal');
		expect(calculator?.closest('form')).toBeNull();
		expect(calculator?.compareDocumentPosition(forms[0] as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
	});

	it('shows no bills or legislator note for a state that pays', async () => {
		await renderState(newYork, [openBill]);
		expect(testPage.getByRole('heading', { name: 'Ask your state legislators' }).elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('link', { name: /another state/ })).toBeVisible();
	});
});

describe('the calculator (#3086, #3326)', () => {
	it('asks for a region before it shows a total, then totals visits and the birth', async () => {
		await renderState(newYork);
		await expect.element(testPage.getByText('Pick a region to see your total.')).toBeVisible();
		expect(testPage.getByText(/needs scripts turned on/).elements()).toHaveLength(0);
		await expect.element(testPage.getByText('Prenatal or postpartum, from 0 to 8')).toBeVisible();
		await testPage.getByLabelText('Perinatal visits').fill('3');
		await testPage.getByLabelText('Include the birth').click();
		await testPage.getByLabelText('New York City').click();
		await expect.element(testPage.getByText('3 visits × $93.75 = $281.25')).toBeVisible();
		await expect.element(testPage.getByText('The birth is $750.00')).toBeVisible();
		await expect.element(testPage.getByText('Your total at fee-for-service rates is $1,031.25')).toBeVisible();
		await testPage.getByLabelText('Include the birth').click();
		expect(testPage.getByText(/^The birth is/).elements()).toHaveLength(0);
	});

	it('says "1 visit", counts 8 when more are typed, and 0 for a cleared field', async () => {
		await renderState(newYork);
		await testPage.getByLabelText('Rest of State').click();
		await testPage.getByLabelText('Perinatal visits').fill('1');
		await expect.element(testPage.getByText('1 visit × $84.37 = $84.37')).toBeVisible();
		await testPage.getByLabelText('Perinatal visits').fill('12');
		await expect.element(testPage.getByText(/so I've counted 8/)).toBeVisible();
		await expect.element(testPage.getByText('Your total at fee-for-service rates is $674.96')).toBeVisible();
		await testPage.getByLabelText('Perinatal visits').fill('');
		await expect.element(testPage.getByText('Your total at fee-for-service rates is $0.00')).toBeVisible();
	});

	it('needs no region in a state with one rate, and takes any count where the schedule has no cap', async () => {
		const flat: StateFees = {
			...quiet,
			status: 'fee-schedule',
			services: [{ id: 'unit', label: 'Doula support', unit: 'hour', units: 'hours', cents: { all: 5000 } }]
		};
		await renderState(flat);
		await expect.element(testPage.getByText('As many as you bill')).toBeVisible();
		await testPage.getByLabelText('Doula support').fill('20');
		await expect.element(testPage.getByText('20 hours × $50.00 = $1,000.00')).toBeVisible();
		expect(testPage.getByText(/Most you can bill/).elements()).toHaveLength(0);
	});
});

describe('a state whose Medicaid does not pay doulas (#3326)', () => {
	it("with no open bill, gives a note to send and the legislature's lookup", async () => {
		await renderState(quiet);
		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'Does Wyoming Medicaid pay for a doula?' }))
			.toBeVisible();
		await expect.element(testPage.getByText("There's no open bill about doulas in Wyoming.")).toBeVisible();
		await expect.element(testPage.getByText(/Medicaid in 2 states and DC already pays for it/)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Find your legislators on the site of the Wyoming Legislature' }))
			.toHaveAttribute('href', 'https://wyoleg.gov/Legislators');
		expect(document.querySelector('table')).toBeNull();
	});

	it('says nothing about bills when the bills check has not run, and still gives the note', async () => {
		await renderState(quiet, [], undefined, false);
		await expect.element(testPage.getByText("Here's a short note you could send.")).toBeVisible();
		expect(testPage.getByText(/open bill/).elements()).toHaveLength(0);
	});

	it('links an open bill that names Medicaid to its page here, and asks for support instead of the note', async () => {
		await renderState(quiet, [openBill], '/doula-legislation/wyoming');
		await expect.element(testPage.getByRole('link', { name: 'HB 12' })).toHaveAttribute('href', openBill.path);
		await expect
			.element(testPage.getByRole('link', { name: 'Every bill about doulas in Wyoming' }))
			.toHaveAttribute('href', '/doula-legislation/wyoming');
		await expect.element(testPage.getByText(/A bill above names Medicaid/)).toBeVisible();
		expect(document.querySelector('blockquote')).toBeNull();
	});

	it('still gives the note when the open bills do not name Medicaid', async () => {
		await renderState(quiet, [{ ...openBill, isAboutMedicaid: false, title: 'Doula certification.' }]);
		await expect.element(testPage.getByText(/None of the open bills about doulas in Wyoming names Medicaid/)).toBeVisible();
		await expect.element(testPage.getByText(/I'm a doula in \[your town\]/)).toBeVisible();
	});

	it('keeps an unsettled state out of search, and asks no one to write about it', async () => {
		await renderState({ ...quiet, status: 'unconfirmed' }, [openBill]);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow');
		await expect.element(testPage.getByRole('link', { name: 'HB 12' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Ask your state legislators' }).elements()).toHaveLength(0);
	});
});

function stateFees(code: string): StateFees {
	const fees = STATE_FEES.find((candidate) => candidate.code === code);
	if (fees === undefined) throw new Error(`${code} is missing`);
	return fees;
}

describe('the other kinds of state page (#3326)', () => {
	it('holds visits before and after the birth to the cap they share', async () => {
		await renderState(stateFees('MD'));
		await testPage.getByLabelText('Time before the birth, in 15-minute units').fill('20');
		await testPage.getByLabelText('Time after the birth, in 15-minute units').fill('20');
		await expect.element(testPage.getByText("The schedule pays for up to 32 units (8 visits) in all, so I've counted 32.")).toBeVisible();
		await expect.element(testPage.getByText('12 units × $19.62 = $235.44')).toBeVisible();
		await expect.element(testPage.getByRole('table').getByText('$1,427.84')).toBeVisible();
	});

	it('shows an alternative in the table and leaves it out of the sum', async () => {
		await renderState(stateFees('OR'));
		await expect.element(testPage.getByRole('table').getByText('$645.00')).toBeVisible();
		await testPage.getByLabelText('Include the package').click();
		await testPage.getByLabelText('Visits beyond the package').fill('4');
		await expect.element(testPage.getByText('Your total at fee-for-service rates is $2,365.00')).toBeVisible();
		expect(testPage.getByLabelText(/without the package/).elements()).toHaveLength(0);
	});

	it('gives a state whose services are alternatives the table and no calculator', async () => {
		await renderState(stateFees('DC'));
		await expect.element(testPage.getByRole('table').getByText('$762.98')).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Add up your total' }).elements()).toHaveLength(0);
		await expect.element(testPage.getByText(/The 2027 rates weren't posted/)).toBeVisible();
	});

	it('says where a covered state publishes its rate, with no table', async () => {
		await renderState({ ...quiet, code: 'DE', status: 'covered', findLegislator: undefined });
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'How Delaware Medicaid pays a doula' })).toBeVisible();
		expect(document.querySelector('table')).toBeNull();
		expect(testPage.getByRole('heading', { name: 'Ask your state legislators' }).elements()).toHaveLength(0);
	});

	it('does not ask a state that has passed a law to pass one', async () => {
		await renderState(stateFees('VT'), [{ ...openBill, stage: 'law', isOpen: false }]);
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'When Vermont Medicaid starts paying doulas' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'HB 12' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Ask your state legislators' }).elements()).toHaveLength(0);
	});
});
