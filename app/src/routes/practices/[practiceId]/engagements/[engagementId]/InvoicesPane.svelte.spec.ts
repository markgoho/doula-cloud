import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { componentOf } from '#testing/componentOf.js';
import { invoicesPaneSection } from '#testing/invoicesSection.js';
import { openInvoice } from '#testing/openInvoice.js';
import { loadFailure, type PaneSetup } from '#testing/sectionPane.js';
import InvoicesPaneComponent from './InvoicesPane.svelte';
import type { Properties } from './InvoicesPane.types.js';
import { contractorInvoices, session } from './page.fixture.js';
import { question } from '#testing/question.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const InvoicesPane = componentOf<Properties>(InvoicesPaneComponent);


const owner = { ...session, roles: ['owner'], isContractor: false };

async function setup({ section, properties }: PaneSetup<Properties> = {}) {
	await page.viewport(1280, 900);
	await render(InvoicesPane, {
		section: invoicesPaneSection(section),
		session: owner,
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		clientName: 'Millie Boyd',
		clientsCanPay: true,
		engagementKind: 'birth',
		loadFailure,
		...properties
	});
}

const loading = () => page.getByRole('status', { name: 'Loading the Invoices' });
const createButton = () => page.getByRole('button', { name: 'Send an Invoice' });

async function sendOne() {
	await createButton().click();
	for (const answer of ['All at once', 'In 7 days']) {
		await page.getByRole('radio', { name: answer }).click();
		await page.getByRole('button', { name: 'Continue' }).click();
	}
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByRole('button', { name: /^Send \$.* Invoice$/ }).click();
}

describe('the Invoices pane', () => {
	it('waits for the Contract read before saying anything', async () => {
		await setup({ section: { isContractRead: false } });

		await expect.element(loading()).toBeVisible();
		expect(createButton().elements()).toHaveLength(0);
	});

	it('says what Invoices wait for, with no action, before the Contract is signed (#2146)', async () => {
		await setup({ section: { signedContractStatus: undefined } });

		await expect.element(page.getByText('Invoices start once Millie Boyd signs the Contract.')).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('draws no answer while the reads are out', async () => {
		await setup({ section: { isReady: false } });

		await expect.element(loading()).toBeVisible();
		expect(page.getByText('No Invoices yet.').elements()).toHaveLength(0);
		expect(createButton().elements()).toHaveLength(0);
	});

	it('says a failed read with a retry, in place of the list', async () => {
		const reload = vi.fn(async () => {});
		await setup({ section: { error: 'down', isReady: false, reload } });

		await page.getByRole('button', { name: "Couldn't load the Invoices" }).click();

		expect(reload).toHaveBeenCalledOnce();
		expect(loading().elements()).toHaveLength(0);
	});

	it.each([
		['billingModeError', "We couldn't load how this Practice bills."],
		['paymentTermsError', "We couldn't load the payment terms."]
	])('says %s', async (key, message) => {
		await setup({ section: { [key]: message, isReady: false } });

		await expect.element(page.getByRole('alert').filter({ hasText: message })).toBeVisible();
	});

	it('lists the Invoices for an Owner with no line of counts', async () => {
		await setup();

		await expect.element(page.getByText('No Invoices yet.')).toBeVisible();
		await expect.element(createButton()).toBeVisible();
		expect(page.getByText(/Invoices? open/).elements()).toHaveLength(0);
	});

	it('shows a contractor her rows, her count, and that money is not hers to see (#2094)', async () => {
		await setup({
			section: {
				canReadMoney: false,
				contractorInvoices,
				contractorStateLine: { text: '5 Invoices open, 2 overdue.', isOverdue: true },
				billing: undefined,
				owed: undefined
			},
			properties: { session: { ...session, roles: ['doula'], isContractor: true } }
		});

		await expect.element(page.getByText('5 Invoices open, 2 overdue.')).toBeVisible();
		await expect.element(page.getByText(/^Sent Aug 1(, 2026)?$/).last()).toBeVisible();
		await expect.element(page.getByText('12 days overdue').last()).toBeVisible();
		expect(page.getByText(/\$/).elements()).toHaveLength(0);
	});

	it('hands a new Invoice to the section, and says it was created', async () => {
		const create = vi.fn(async () => {});
		await setup({ section: { create } });

		await sendOne();

		await expect.element(page.getByText('Invoice sent to Millie Boyd by email.')).toBeVisible();
		expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ reminders: [] }));
	});

	it('hands a reminder, and one turned on, to the section', async () => {
		const remind = vi.fn(async () => {});
		const setReminders = vi.fn(async () => {});
		const invoice = { ...openInvoice, dueOn: '2099-12-01', canRemind: true, reminders: [{ timing: 'before' as const, on: '2099-11-28', state: 'off' as const }] };
		await setup({ section: { invoices: [invoice], remind, setReminders } });

		await page.getByRole('checkbox', { name: /^Email a reminder/ }).click();
		await vi.waitFor(() => expect(setReminders).toHaveBeenCalledExactlyOnceWith('invoice-1', ['before']));
		await page.getByRole('button', { name: 'Email a reminder now' }).click();
		await vi.waitFor(() => expect(remind).toHaveBeenCalledExactlyOnceWith('invoice-1'));
	});

	it('asks the section which hours are not on an Invoice yet, on a Contract sold by the hour', async () => {
		const loadHours = vi.fn(async () => ({ visits: [], missing: [], totals: [] }));
		await setup({ section: { isSoldByTheHour: true, loadHours } });

		await page.getByRole('button', { name: 'Bill hours worked' }).click();

		await vi.waitFor(() => expect(loadHours).toHaveBeenCalled());
	});

	it("keeps the form and says the refusal when the section's create is refused", async () => {
		await setup({
			section: {
				create: async () => {
					throw new Error('No Contract is signed.');
				}
			}
		});

		await sendOne();

		await expect.element(page.getByText('No Contract is signed.')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Check and send' })).toBeVisible();
	});

	it('says why no Invoice can be created for this Client', async () => {
		await setup({ properties: { createRefusal: 'This Client was erased, so no Invoice can be created.' } });

		await expect.element(page.getByText('This Client was erased, so no Invoice can be created.')).toBeVisible();
		expect(createButton().elements()).toHaveLength(0);
	});

	it("sends an Owner's statement of what Medicaid does not cover", async () => {
		const createNotCovered = vi.fn(async () => {});
		await setup({ section: { createNotCovered, medicaidBlock: { blocked: true, canOverride: true, notCovered: [] } } });

		await question('Service').choose('Another service, written in');
		await page.getByLabelText('Service this Invoice is for').fill('Lactation visit');
		await page.getByRole('button', { name: 'Send Invoice for this service' }).click();

		await vi.waitFor(() => expect(createNotCovered).toHaveBeenCalledWith('Lactation visit'));
	});
});
