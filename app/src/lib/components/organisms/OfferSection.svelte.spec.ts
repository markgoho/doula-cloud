import { page } from 'vitest/browser';
import { describe, expect, it, vi, type Mock } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { DOULA_RADIOS_MAX } from '#lib/engagementRequest.js';
import OfferSection from './OfferSection.svelte';
import type { EngagementOffers, GetsWork, NewOffer, Offer } from '#lib/offer.js';
import { RefusalError, SERVICE_PROBLEM } from '#lib/formErrors.js';

const YEAR = new Date().getUTCFullYear();
const contractor = { staffId: 'staff-1', name: 'Renata Alvarez', employmentType: 'contractor' };
const employee = { staffId: 'staff-2', name: 'Dana Okafor', employmentType: 'employee' };

const openOffer: Offer = {
	offerId: 'offer-1',
	state: 'offered',
	clientFirstInitial: 'R',
	clientArea: 'North side',
	dueDate: '2027-01-04',
	amountCents: 45_000,
	terms: 'Two prenatal visits.',
	employmentType: 'contractor',
	offeredAt: `${YEAR}-08-01T00:00:00Z`,
	expiresAt: `${YEAR}-08-08T00:00:00Z`,
	getsWork: 'first_yes',
	isFamilyPick: false,
	isShown: false,
	targetName: 'Renata Alvarez',
	targetAddress: 'renata@example.test'
};

const declinedOffer: Offer = { ...openOffer, offerId: 'offer-2', state: 'declined', decidedAt: `${YEAR}-08-03T00:00:00Z` };

const employees = (count: number) =>
	Array.from({ length: count }, (_, index) => ({
		staffId: `staff-${index}`,
		name: `Doula Number${index}`,
		employmentType: 'employee'
	}));

interface SetupOptions {
	offers?: Offer[];
	/** `undefined`, passed by name, is the roster that could not be read
	 * (#1432) -- so the default roster is applied only when the key is
	 * absent, which a destructuring default cannot tell apart. */
	doulas?: { staffId: string; name: string; employmentType: string }[] | undefined;
	clientName?: string;
	dueDate?: string;
	onCreate?: (offer: NewOffer) => Promise<void>;
	onWithdraw?: (offerId: string) => Promise<void>;
	getsWork?: GetsWork;
	familyPick?: EngagementOffers['familyPick'];
	familyActs?: { onBook?: Mock; onShow?: Mock; onFamilyMet?: Mock; onNewDay?: Mock };
	/** The form opens only when asked (#2004); most cases are about the
	 * form, so setup opens it unless a case is about the rows. */
	isFormOpened?: boolean;
}

async function setup(options: SetupOptions = {}) {
	const {
		offers = [],
		clientName = 'Rosa Martinez',
		dueDate,
		onCreate = vi.fn().mockResolvedValue(undefined),
		onWithdraw = vi.fn().mockResolvedValue(undefined)
	} = options;
	const doulas = 'doulas' in options ? options.doulas : [contractor, employee];
	const familyActs = {
		onBook: vi.fn().mockResolvedValue(undefined),
		onShow: vi.fn().mockResolvedValue(undefined),
		onFamilyMet: vi.fn().mockResolvedValue(undefined),
		onNewDay: vi.fn().mockResolvedValue(undefined),
		...options.familyActs
	};
	const { container } = await render(OfferSection, {
		timeZone: 'America/New_York',
		offers,
		doulas,
		clientName,
		dueDate,
		getsWork: options.getsWork,
		familyPick: options.familyPick,
		onCreate,
		onWithdraw,
		...familyActs
	});
	if (options.isFormOpened ?? true) await openForm();
	return { container, onCreate, onWithdraw, ...familyActs };
}

async function openForm() {
	await page.getByRole('button', { name: 'Offer this work' }).click();
}

// "Withdraw" alone doesn't say which Offer it withdraws (#515); the
// distinguishing name is a sibling joined by aria-describedby, the same
// pattern the Edit link fix (#513) and CheckAnswers' Change links use, so
// no accessible query names it directly.
function describedByText(container: HTMLElement, button: ReturnType<typeof page.getByRole>): string {
	const describedBy = button.element().getAttribute('aria-describedby') ?? '';
	return container.querySelector(`#${describedBy}`)?.textContent ?? '';
}

/**
 * The fragment of each error-summary link that no element on the page
 * carries as its id (#1432). querySelector, as svelte-tests.md's case 3:
 * an id is not in the accessible tree, and "every link has somewhere to
 * go" is a fact about the document, not about any one element.
 */
function danglingSummaryTargets(container: HTMLElement): string[] {
	return [...container.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
		.map((link) => link.getAttribute('href')!)
		.filter((fragment) => container.querySelector(fragment) === null);
}

/**
 * Answers "Offer this work to" with someone already here. The question
 * opens with nothing chosen (#1914), so a send to a Doula answers it.
 */
async function chooseSomeoneHere() {
	await page.getByLabelText('Someone already at this Practice').click();
}

/**
 * Fills the always-present facts, which every send needs.
 */
async function fillFacts() {
	await page.getByLabelText('First Doula to say yes').click();
	await page.getByLabelText("Client's first initial").fill('R');
	await page.getByLabelText('General area').fill('North side');
	await page.getByLabelText('Due date').fill('2027-01-04');
}

/**
 * Answers "Offer this work to" with the contractor on the roster.
 */
async function chooseContractor() {
	await chooseSomeoneHere();
	await page.getByLabelText('Renata Alvarez').click();
}

async function fillFactsAndSend() {
	await fillFacts();
	await page.getByRole('button', { name: 'Send Offer' }).click();
}

describe('OfferSection.svelte', () => {
	// #2755: the section's first line.
	it.each([
		['one open', [openOffer], '1 Offer open, sent Jul 31.'],
		['none open', [declinedOffer], 'No Offer is open.']
	])('says how many Offers are open: %s', async (_case, offers, line) => {
		await setup({ offers, isFormOpened: false });

		await expect.element(page.getByText(line)).toBeVisible();
	});

	it('says how many Offers are open, in the plural', async () => {
		await setup({ offers: [openOffer, { ...openOffer, offerId: 'offer-3' }], isFormOpened: false });

		await expect.element(page.getByText('2 Offers open, sent Jul 31.')).toBeVisible();
	});

	it('says so when nobody has been offered the work yet, and offers the work from there', async () => {
		await setup({ isFormOpened: false });

		await expect.element(page.getByText('Nobody has been offered this work yet.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Offer this work' })).toBeVisible();
	});

	// #2004: the rows first; the form only when asked.
	it('shows no form until asked, then opens it with its heading focused', async () => {
		await setup({ offers: [openOffer], isFormOpened: false });

		expect(page.getByRole('button', { name: 'Send Offer' }).elements()).toHaveLength(0);
		await openForm();

		await expect.element(page.getByRole('dialog', { name: 'Offer this work' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send Offer' })).toBeVisible();
	});

	it('closes the form on Cancel, back to the one opener', async () => {
		await setup({ offers: [openOffer] });

		await page.getByRole('button', { name: 'Cancel' }).click();

		expect(page.getByRole('button', { name: 'Send Offer' }).elements()).toHaveLength(0);
		await expect.element(page.getByRole('button', { name: 'Offer this work' })).toBeVisible();
	});

	// #2103: Cancel took the focused button with the form, so focus fell to
	// the page; it goes back to the opener, as GOV.UK's in-place change does.
	it('puts focus back on the opener after Cancel', async () => {
		await setup({ offers: [openOffer] });

		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(page.getByRole('button', { name: 'Offer this work' })).toHaveFocus();
	});

	it('puts focus back on the empty list opener after Cancel', async () => {
		await setup();

		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(page.getByRole('button', { name: 'Offer this work' })).toHaveFocus();
	});

	it('does not move focus to the opener on first render', async () => {
		await setup({ offers: [openOffer], isFormOpened: false });

		await expect.element(page.getByRole('button', { name: 'Offer this work' })).not.toHaveFocus();
	});

	it('closes the form once the Offer is away, and says who was offered it, focused', async () => {
		await setup();

		await chooseSomeoneHere();
		await page.getByLabelText('Dana Okafor').click();
		await fillFactsAndSend();

		await expect.element(page.getByRole('status')).toHaveTextContent('Offer sent to Dana Okafor.');
		await expect.element(page.getByRole('status')).toHaveFocus();
		expect(page.getByRole('button', { name: 'Send Offer' }).elements()).toHaveLength(0);
	});

	it('lists who was asked, what state their Offer is in, and the fee', async () => {
		await setup({ offers: [openOffer], isFormOpened: false });

		await expect.element(page.getByText('Renata Alvarez', { exact: true }).first()).toBeVisible();
		await expect.element(page.getByText('Awaiting a decision')).toBeVisible();
		await expect.element(page.getByText('until Aug 7')).toBeVisible();
		await expect.element(page.getByText('$450.00')).toBeVisible();
		await expect.element(page.getByText('offered Jul 31')).toBeVisible();
	});

	it('heads each card with its answer and the day it is about', async () => {
		const accepted: Offer = { ...openOffer, offerId: 'o-a', state: 'accepted', decidedAt: `${YEAR}-08-03T16:00:00Z` };
		const expired: Offer = { ...openOffer, offerId: 'o-e', state: 'expired' };
		await setup({ offers: [accepted, declinedOffer, expired], isFormOpened: false });

		await expect.element(page.getByText(/^Accepted Aug 3$/)).toBeVisible();
		await expect.element(page.getByText(/^Declined Aug 2$/)).toBeVisible();
		await expect.element(page.getByText(/^Expired Aug 7$/)).toBeVisible();
	});

	it('says no figure for an Offer with no fee, and no Terms without terms', async () => {
		await setup({ offers: [{ ...openOffer, amountCents: undefined, terms: undefined }], isFormOpened: false });

		expect(page.getByText(/^offered /).elements()).toHaveLength(0);
		expect(page.getByText('Read the terms', { exact: true }).elements()).toHaveLength(0);
	});

	it('keeps the open Offer a card first and puts the closed ones under Earlier Offers as rows', async () => {
		const withdrawn: Offer = { ...openOffer, offerId: 'o-w', state: 'withdrawn', targetName: 'Dana Okafor', terms: 'Withdrawn terms.', decidedAt: `${YEAR}-08-03T16:00:00Z` };
		const expired: Offer = { ...openOffer, offerId: 'o-e', state: 'expired', targetName: 'Lena Vasquez', amountCents: undefined, terms: undefined };
		await setup({ offers: [declinedOffer, withdrawn, openOffer, expired], isFormOpened: false });

		const earlier = page.getByRole('heading', { name: 'Earlier Offers', level: 3 });
		await expect.element(earlier).toBeVisible();
		const openCard = page.getByText('Awaiting a decision').element();
		expect(openCard.compareDocumentPosition(earlier.element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		await expect.element(page.getByText(/^Withdrawn Aug 3$/)).toBeVisible();
		await expect.element(page.getByText('Lena Vasquez', { exact: true })).toBeVisible();
		await page.getByText('Read the terms', { exact: true }).nth(2).click();
		await expect.element(page.getByText('Withdrawn terms.')).toBeVisible();
		expect(page.getByRole('button', { name: 'Withdraw', exact: true }).elements()).toHaveLength(1);
	});

	it('shows the reason on a declined Offer, and no Reason where none was given', async () => {
		await setup({
			offers: [{ ...declinedOffer, declineReason: 'I am at another birth that week' }, { ...declinedOffer, offerId: 'o-d' }],
			isFormOpened: false
		});

		await expect.element(page.getByText('I am at another birth that week')).toBeVisible();
		expect(page.getByText('Reason', { exact: true }).elements()).toHaveLength(1);
	});

	describe('a Doula who already holds an Offer for this work (#3328)', () => {
		const held = [
			{ ...openOffer, targetStaffId: 'staff-1' },
			{ ...declinedOffer, targetStaffId: 'staff-2', targetName: 'Dana Okafor' }
		];

		it('is marked in the picker, and an open Offer stops a second one before it is sent', async () => {
			const { onCreate } = await setup({ offers: held });
			await chooseSomeoneHere();

			await page.getByRole('radio', { name: 'Renata Alvarez (Offer open until Aug 7)' }).click();
			await page.getByLabelText('Fee (USD)').fill('450');
			await fillFactsAndSend();

			await expect
				.element(page.getByRole('link', { name: 'Select another Doula. This Doula already has an open Offer for this work.' }))
				.toBeVisible();
			expect(onCreate).not.toHaveBeenCalled();
		});

		it('can be offered it again after declining, and is named without the marker', async () => {
			const { onCreate } = await setup({ offers: held });
			await chooseSomeoneHere();

			await page.getByRole('radio', { name: 'Dana Okafor (declined Aug 2)' }).click();
			await fillFactsAndSend();

			await expect.element(page.getByRole('status')).toHaveTextContent('Offer sent to Dana Okafor.');
			expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ staffId: 'staff-2' }));
		});

		it('is marked in the select a long roster gets', async () => {
			const doulas = employees(DOULA_RADIOS_MAX + 1);
			await setup({ offers: held, doulas });
			await chooseSomeoneHere();

			await expect
				.element(page.getByRole('option', { name: 'Doula Number1 (Offer open until Aug 7)' }))
				.toBeInTheDocument(); // an option in a closed select has no box to be visible
			expect(page.getByRole('option', { name: 'Doula Number3', exact: true }).elements()).toHaveLength(1);
		});
	});

	it('draws no Earlier Offers heading while every Offer is open', async () => {
		await setup({ offers: [openOffer], isFormOpened: false });

		expect(page.getByRole('heading', { name: 'Earlier Offers' }).elements()).toHaveLength(0);
	});

	it('draws only rows when no Offer is open', async () => {
		await setup({ offers: [declinedOffer], isFormOpened: false });

		await expect.element(page.getByRole('heading', { name: 'Earlier Offers' })).toBeVisible();
		await expect.element(page.getByText('No Offer is open.')).toBeVisible();
	});

	it('keeps the terms behind a closed disclosure that reads as a thing to press', async () => {
		await setup({ offers: [openOffer], isFormOpened: false });

		await expect.element(page.getByText('Read the terms', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Two prenatal visits.')).not.toBeVisible();
		await page.getByText('Read the terms', { exact: true }).click();
		await expect.element(page.getByText('Two prenatal visits.')).toBeVisible();
	});

	it('falls back to the invited address for an Offer nobody has accepted yet', async () => {
		await setup({ offers: [{ ...openOffer, targetName: '' }], doulas: [], isFormOpened: false });

		await expect.element(page.getByText('renata@example.test', { exact: true }).first()).toBeVisible();
	});

	it('asks first when Withdraw is pressed, saying what it does, and sends nothing', async () => {
		const { onWithdraw } = await setup({ offers: [openOffer], isFormOpened: false });

		await page.getByRole('button', { name: 'Withdraw', exact: true }).click();

		expect(onWithdraw).not.toHaveBeenCalled();
		await expect.element(page.getByRole('heading', { name: 'Withdraw this Offer?' })).toHaveFocus();
		await expect.element(page.getByText('Renata Alvarez can no longer accept this work. You can offer it again.')).toBeVisible();
	});

	it('withdraws an open Offer once the Withdraw the Offer button is pressed', async () => {
		const { onWithdraw } = await setup({ offers: [openOffer], isFormOpened: false });

		await page.getByRole('button', { name: 'Withdraw', exact: true }).click();
		await page.getByRole('button', { name: 'Withdraw the Offer' }).click();

		expect(onWithdraw).toHaveBeenCalledWith('offer-1');
		await expect.element(page.getByRole('heading', { name: 'Withdraw this Offer?' })).not.toBeInTheDocument();
	});

	it('sends nothing on Cancel and hands focus back to Withdraw', async () => {
		const { onWithdraw } = await setup({ offers: [openOffer], isFormOpened: false });

		await page.getByRole('button', { name: 'Withdraw', exact: true }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();

		expect(onWithdraw).not.toHaveBeenCalled();
		await expect.element(page.getByRole('button', { name: 'Withdraw', exact: true })).toHaveFocus();
	});

	it('names the Withdraw button by who was offered the work', async () => {
		const other: Offer = { ...openOffer, offerId: 'offer-2', targetName: '', targetAddress: 'jo@example.test' };
		const { container } = await setup({ offers: [openOffer, other], isFormOpened: false });

		const withdrawButtons = page.getByRole('button', { name: 'Withdraw', exact: true });
		expect(describedByText(container, withdrawButtons.first())).toBe('Renata Alvarez');
		expect(describedByText(container, withdrawButtons.nth(1))).toBe('jo@example.test');
	});

	it('offers no withdrawal on an Offer that is already closed', async () => {
		await setup({ offers: [{ ...openOffer, state: 'declined' }], isFormOpened: false });

		await expect.element(page.getByText('Declined', { exact: true })).toBeVisible();
		expect(page.getByRole('button', { name: 'Withdraw' }).elements()).toHaveLength(0);
	});

	it.each([
		['shows the error when onWithdraw throws', new Error('no open offer found at this practice'), 'no open offer found at this practice'],
		['falls back to a generic message when onWithdraw rejects with a non-Error', 'boom', 'We could not withdraw the Offer.']
	])('%s', async (_name, rejection, shown) => {
		const onWithdraw = vi.fn().mockRejectedValue(rejection);
		await setup({ offers: [openOffer], onWithdraw, isFormOpened: false });

		await page.getByRole('button', { name: 'Withdraw', exact: true }).click();
		await page.getByRole('button', { name: 'Withdraw the Offer' }).click();

		await expect.element(page.getByText(shown)).toBeVisible();
	});

	it('opens the Offer this work dialog with focus in its first question', async () => {
		await setup();

		await expect.element(page.getByRole('radio', { name: 'Someone already at this Practice' })).toHaveFocus();
	});

	it("pre-fills the Client's first initial from her name", async () => {
		await setup();

		await expect.element(page.getByLabelText("Client's first initial")).toHaveValue('R');
	});

	// #2230: the Engagement already knows its due date, so the form does
	// not ask for it again from blank. It stays a field: what is sent is
	// what the sender saw (#230).
	it('pre-fills the due date the Engagement holds, and seeds the next Offer with it again', async () => {
		const { onCreate } = await setup({ dueDate: '2027-01-29' });

		await expect.element(page.getByLabelText('Due date')).toHaveValue('2027-01-29');
		await chooseSomeoneHere();
		await page.getByLabelText('Dana Okafor').click();
		await page.getByLabelText('First Doula to say yes').click();
		await page.getByLabelText('General area').fill('North side');
		await page.getByRole('button', { name: 'Send Offer' }).click();

		expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ dueDate: '2027-01-29' }));
		await openForm();
		await expect.element(page.getByLabelText('Due date')).toHaveValue('2027-01-29');
	});

	it('asks for a fee once a contractor is chosen, and sends it in cents', async () => {
		const { onCreate } = await setup();

		await chooseContractor();
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFacts();
		await page.getByLabelText('Terms').fill('Two prenatal visits.');
		await page.getByRole('button', { name: 'Send Offer' }).click();

		expect(onCreate).toHaveBeenCalledWith({
			staffId: 'staff-1',
			amountCents: 45_000,
			terms: 'Two prenatal visits.',
			clientFirstInitial: 'R',
			clientArea: 'North side',
			dueDate: '2027-01-04',
			getsWork: 'first_yes'
		});
	});

	it('asks for no fee when the chosen Doula is an employee', async () => {
		const { onCreate } = await setup();

		await chooseSomeoneHere();
		await page.getByLabelText('Dana Okafor').click();
		expect(page.getByLabelText('Fee (USD)').elements()).toHaveLength(0);

		await fillFactsAndSend();

		expect(onCreate).toHaveBeenCalledWith({
			staffId: 'staff-2',
			terms: undefined,
			clientFirstInitial: 'R',
			clientArea: 'North side',
			dueDate: '2027-01-04',
			getsWork: 'first_yes'
		});
	});

	it('offers work to an email address, which always joins her as a contractor and so carries a fee', async () => {
		const { onCreate } = await setup();

		await page.getByLabelText('Someone new, by email').click();
		await page.getByLabelText('Email address').fill('new@example.test');
		await page.getByLabelText('Fee (USD)').fill('520');
		await fillFactsAndSend();

		expect(onCreate).toHaveBeenCalledWith({
			email: 'new@example.test',
			amountCents: 52_000,
			terms: undefined,
			clientFirstInitial: 'R',
			clientArea: 'North side',
			dueDate: '2027-01-04',
			getsWork: 'first_yes'
		});
	});

	it('says that joining by email makes a contractor, so the fee is not a surprise', async () => {
		await setup();

		await page.getByLabelText('Someone new, by email').click();

		// The reason is the Fee field's own hint, not a loose line (#2023).
		await expect
			.element(page.getByLabelText('Fee (USD)'))
			.toHaveAccessibleDescription('Someone you invite by email joins as a contractor, so this Offer pays a fee.');
	});

	it('refuses a zero fee without calling onCreate', async () => {
		const { onCreate } = await setup();

		await chooseContractor();
		await page.getByLabelText('Fee (USD)').fill('0');
		await fillFactsAndSend();

		expect(onCreate).not.toHaveBeenCalled();
		// .first() -- #1228's ErrorSummary repeats the message as a link,
		// so it now appears twice on screen (the summary and the field).
		await expect.element(page.getByText('Enter a fee greater than zero').first()).toBeVisible();
	});

	// With nobody to pick, so the email field stays drawn after the send:
	// with a roster, the question opens with nothing chosen again and the
	// field goes with it (see "opens with nothing chosen again" below).
	it('clears the typed fields once the Offer is away', async () => {
		await setup({ doulas: [] });

		await page.getByLabelText('Email address').fill('new@example.test');
		await page.getByLabelText('Fee (USD)').fill('520');
		await fillFactsAndSend();
		await openForm();

		await expect.element(page.getByLabelText('Email address')).toHaveValue('');
		await expect.element(page.getByLabelText('General area')).toHaveValue('');
	});

	it('shows the error when onCreate throws', async () => {
		const onCreate = vi.fn().mockRejectedValue(new Error('that address already holds a membership'));
		await setup({ onCreate });

		await chooseContractor();
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		await expect.element(page.getByText('that address already holds a membership').first()).toBeVisible();
	});

	it('falls back to the service problem message when onCreate rejects with a non-Error', async () => {
		const onCreate = vi.fn().mockRejectedValue('boom');
		await setup({ onCreate });

		await chooseContractor();
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		await expect.element(page.getByText(SERVICE_PROBLEM).first()).toBeVisible();
	});

	it('puts a refusal naming the address under the address field, with the summary focused and what was typed kept', async () => {
		const onCreate = vi
			.fn()
			.mockRejectedValue(new RefusalError('That address cannot receive email.', { email: 'That address cannot receive email.' }, 400));
		await setup({ onCreate, doulas: [] });

		await page.getByLabelText('Email address').fill('new.doula@example.test');
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		await expect.element(page.getByLabelText('Email address')).toHaveAccessibleDescription('That address cannot receive email.');
		await expect.element(page.getByRole('link', { name: 'That address cannot receive email.' })).toHaveAttribute('href', '#offer-email');
		await expect.poll(() => document.activeElement?.textContent).toContain('There is a problem');
		await expect.element(page.getByLabelText('Email address')).toHaveValue('new.doula@example.test');
		await expect.element(page.getByLabelText('Fee (USD)')).toHaveValue('450');
		await expect.element(page.getByLabelText('General area')).toHaveValue('North side');
	});

	it('puts a refusal naming the address under the Doula question when the address came off her Membership', async () => {
		const onCreate = vi
			.fn()
			.mockRejectedValue(new RefusalError('That address cannot receive email.', { email: 'That address cannot receive email.' }, 409));
		await setup({ onCreate });

		await chooseContractor();
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		await expect.element(page.getByRole('link', { name: 'That address cannot receive email.' })).toHaveAttribute('href', '#offer-doula-staff-1');
		await expect.element(page.getByRole('radio', { name: 'Renata Alvarez' })).toBeChecked();
	});

	it.each([
		['staffId', '#offer-doula-staff-1'],
		['amountCents', '#offer-fee'],
		['clientFirstInitial', '#offer-initial'],
		['clientArea', '#offer-area'],
		['dueDate', '#offer-due-date'],
		['terms', '#offer-terms']
	])('puts a refusal naming %s under its own field', async (key, href) => {
		const message = `The BFF refused ${key}.`;
		const onCreate = vi.fn().mockRejectedValue(new RefusalError(message, { [key]: message }, 400));
		await setup({ onCreate });

		await chooseContractor();
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		await expect.element(page.getByRole('link', { name: message })).toHaveAttribute('href', href);
	});

	it('puts a refusal naming the Doula on the select the summary links, and the link moves focus there', async () => {
		const message = 'Choose a Doula';
		const onCreate = vi.fn().mockRejectedValue(new RefusalError(message, { staffId: message }, 400));
		const { container } = await setup({ onCreate, doulas: employees(DOULA_RADIOS_MAX + 1) });

		await chooseSomeoneHere();
		await page.getByLabelText('Doula', { exact: true }).selectOptions('staff-3');
		await fillFactsAndSend();

		await expect.element(page.getByRole('link', { name: message })).toHaveAttribute('href', '#offer-doula');
		await expect.element(page.getByLabelText('Doula', { exact: true })).toHaveAccessibleDescription(message);
		expect(danglingSummaryTargets(container)).toEqual([]);
		await page.getByRole('link', { name: message }).click();
		await expect.element(page.getByLabelText('Doula', { exact: true })).toHaveFocus();
	});

	it('puts a refusal naming the Doula on the group the summary links when radios are drawn', async () => {
		const message = 'Choose a Doula';
		const onCreate = vi.fn().mockRejectedValue(new RefusalError(message, { staffId: message }, 400));
		await setup({ onCreate });

		await chooseSomeoneHere();
		await page.getByRole('radio', { name: 'Renata Alvarez' }).click();
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		await expect.element(page.getByRole('link', { name: message })).toHaveAttribute('href', '#offer-doula-staff-1');
		await expect.element(page.getByRole('group', { name: 'Doula', exact: true })).toHaveTextContent(message);
		await page.getByRole('link', { name: message }).click();
		await expect.element(page.getByRole('radio', { name: 'Renata Alvarez' })).toHaveFocus();
	});

	it('puts a refusal naming the Doula on the question when the address was typed', async () => {
		const message = 'Choose a Doula';
		const onCreate = vi.fn().mockRejectedValue(new RefusalError(message, { staffId: message }, 400));
		await setup({ onCreate, doulas: employees(DOULA_RADIOS_MAX + 1) });

		await page.getByLabelText('Someone new, by email').click();
		await page.getByLabelText('Email address').fill('new.doula@example.test');
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		await expect.element(page.getByRole('link', { name: message })).toHaveAttribute('href', '#offer-target-staff');
		await expect.element(page.getByRole('group', { name: 'Offer this work to' })).toHaveTextContent(message);
	});

	it('shows a 403 as a focused error Notice, with the form still open and filled', async () => {
		const onCreate = vi.fn().mockRejectedValue(new RefusalError('Only an Owner or Admin can offer this work.', undefined, 403));
		await setup({ onCreate });

		await chooseContractor();
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		await expect.element(page.getByRole('alert')).toHaveTextContent('Only an Owner or Admin can offer this work.');
		await expect.element(page.getByRole('alert')).toHaveFocus();
		await expect.element(page.getByLabelText('Fee (USD)')).toHaveValue('450');
		await expect.element(page.getByLabelText('General area')).toHaveValue('North side');
	});

	// #1228: novalidate takes StackedForm's browser refusal away, so this
	// form's own required check is what stops an empty submit now. The
	// Client's first initial is pre-filled from her name (#1228's setup
	// seeds it), so it carries no refusal of its own here.
	it('refuses an empty submit through the summary, without calling onCreate', async () => {
		const { onCreate } = await setup();

		await page.getByRole('button', { name: 'Send Offer' }).click();

		expect(onCreate).not.toHaveBeenCalled();
		await expect.element(page.getByText('There is a problem')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Select who to offer this work to' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Enter the general area' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Enter the due date' })).toBeVisible();
	});

	it('refuses an emptied Client first initial', async () => {
		const { onCreate } = await setup();

		await page.getByLabelText("Client's first initial").fill('');
		await page.getByLabelText('General area').fill('North side');
		await page.getByLabelText('Due date').fill('2027-01-04');
		await chooseContractor();
		await page.getByLabelText('Fee (USD)').fill('450');
		await page.getByRole('button', { name: 'Send Offer' }).click();

		expect(onCreate).not.toHaveBeenCalled();
		await expect.element(page.getByText("Enter the Client's first initial").first()).toBeVisible();
	});

	it('refuses an unpicked Doula, which carried no browser check of its own', async () => {
		const { onCreate } = await setup();

		await chooseSomeoneHere();
		await fillFactsAndSend();

		expect(onCreate).not.toHaveBeenCalled();
		await expect.element(page.getByText('Select a Doula').first()).toBeVisible();
	});

	it('refuses an empty email address for the "someone new" target', async () => {
		const { onCreate } = await setup();

		await page.getByLabelText('Someone new, by email').click();
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		expect(onCreate).not.toHaveBeenCalled();
		await expect.element(page.getByText('Enter an email address').first()).toBeVisible();
	});

	it('refuses a malformed email address, which lost its type="email" browser check', async () => {
		const { onCreate } = await setup();

		await page.getByLabelText('Someone new, by email').click();
		await page.getByLabelText('Email address').fill('not-an-email');
		await page.getByLabelText('Fee (USD)').fill('450');
		await fillFactsAndSend();

		expect(onCreate).not.toHaveBeenCalled();
		await expect
			.element(page.getByText('Enter an email address in the correct format, like name@example.com').first())
			.toBeVisible();
	});

	it('refuses an empty fee for a contractor Doula', async () => {
		const { onCreate } = await setup();

		await chooseContractor();
		await fillFactsAndSend();

		expect(onCreate).not.toHaveBeenCalled();
		await expect.element(page.getByText('Enter a fee').first()).toBeVisible();
	});

	// #1432: a Practice with nobody to pick from. That is a Practice with
	// no Doula at all, and, since #1598 took the sender out of the list the
	// Engagement page hands this form, every solo Owner, whose only Doula is
	// the person at the screen.
	describe('with nobody else at the Practice to pick', () => {
		it('asks no question that has one answer, and says in words why', async () => {
			await setup({ doulas: [] });

			await expect
				.element(
					page.getByText(
						'There is no one at this Practice to offer this work to, so offer it by email.'
					)
				)
				.toBeVisible();
			await expect.element(page.getByLabelText('Email address')).toBeVisible();
			expect(page.getByRole('group', { name: 'Offer this work to' }).elements()).toHaveLength(0);
			expect(page.getByRole('group', { name: 'Doula' }).elements()).toHaveLength(0);
			expect(page.getByRole('radio').elements()).toHaveLength(2);
		});

		it('sends every refusal to a control that is on the page', async () => {
			const { container, onCreate } = await setup({ doulas: [] });

			await page.getByRole('button', { name: 'Send Offer' }).click();

			expect(onCreate).not.toHaveBeenCalled();
			await expect.element(page.getByRole('link', { name: 'Enter an email address' })).toBeVisible();
			expect(page.getByRole('link', { name: 'Select a Doula' }).elements()).toHaveLength(0);
			expect(danglingSummaryTargets(container)).toEqual([]);
			// In the order the fields are on the page, which is the order
			// a reader walking the summary top to bottom is led through.
			expect(
				page
					.getByRole('link')
					.elements()
					.map((link) => link.textContent.trim())
			).toEqual(['Enter an email address', 'Select who gets this work', 'Enter a fee', 'Enter the general area', 'Enter the due date']);
		});

		it('still sends an Offer to an email address, with the fee a contractor carries', async () => {
			const { onCreate } = await setup({ doulas: [] });

			await page.getByLabelText('Email address').fill('new@example.test');
			await page.getByLabelText('Fee (USD)').fill('520');
			await fillFactsAndSend();

			expect(onCreate).toHaveBeenCalledWith({
				email: 'new@example.test',
				amountCents: 52_000,
				terms: undefined,
				clientFirstInitial: 'R',
				clientArea: 'North side',
				dueDate: '2027-01-04',
				getsWork: 'first_yes'
			});
		});

		it('does not say there is no one when the roster could not be read', async () => {
			const { container } = await setup({ doulas: undefined });

			await expect
				.element(
					page.getByText(
						'We could not load who is at this Practice. Offer this work by email, or reload the page to choose someone here.'
					)
				)
				.toBeVisible();
			expect(page.getByText(/There is no one at this practice/).elements()).toHaveLength(0);
			expect(page.getByRole('radio').elements()).toHaveLength(2);

			await page.getByRole('button', { name: 'Send Offer' }).click();

			await expect.element(page.getByRole('link', { name: 'Enter an email address' })).toBeVisible();
			expect(danglingSummaryTargets(container)).toEqual([]);
		});
	});

	it('sends every refusal to a control that is on the page when there is a Doula to pick', async () => {
		const { container } = await setup();

		await chooseSomeoneHere();
		await page.getByRole('button', { name: 'Send Offer' }).click();

		await expect.element(page.getByRole('link', { name: 'Select a Doula' })).toBeVisible();
		expect(danglingSummaryTargets(container)).toEqual([]);
	});

	// #1914, ADR-0055: who gets the work is the sender's answer, so the
	// question opens with nothing chosen, and neither follow-up question
	// is asked until it is answered.
	describe('Offer this work to, with somebody at the Practice to pick', () => {
		it('opens with nothing chosen, and asks neither follow-up question', async () => {
			await setup();

			await expect.element(page.getByRole('group', { name: 'Offer this work to' })).toBeVisible();
			for (const name of ['Someone already at this Practice', 'Someone new, by email']) {
				await expect.element(page.getByRole('radio', { name })).not.toBeChecked();
			}
			expect(page.getByRole('group', { name: 'Doula', exact: true }).elements()).toHaveLength(0);
			expect(page.getByLabelText('Email address').elements()).toHaveLength(0);
			expect(page.getByLabelText('Fee (USD)').elements()).toHaveLength(0);
		});

		it('asks which Doula, with nobody chosen, once someone already here is chosen', async () => {
			await setup();

			await chooseSomeoneHere();

			await expect.element(page.getByRole('group', { name: 'Doula', exact: true })).toBeVisible();
			for (const name of ['Renata Alvarez', 'Dana Okafor']) {
				await expect.element(page.getByRole('radio', { name })).not.toBeChecked();
			}
		});

		// #2569: past DOULA_RADIOS_MAX, a select, as on Start work.
		it('asks which Doula as a select past DOULA_RADIOS_MAX, and as radios at that number', async () => {
			const { container, onCreate } = await setup({ doulas: employees(DOULA_RADIOS_MAX + 1) });

			await chooseSomeoneHere();

			expect(page.getByRole('radio', { name: /Doula Number/ }).elements()).toHaveLength(0);
			await expect.element(page.getByLabelText('Doula', { exact: true })).toBeVisible();
			await fillFactsAndSend();

			expect(onCreate).not.toHaveBeenCalled();
			await expect.element(page.getByRole('link', { name: 'Select a Doula' })).toHaveAttribute('href', '#offer-doula');
			expect(danglingSummaryTargets(container)).toEqual([]);

			await page.getByLabelText('Doula', { exact: true }).selectOptions('staff-3');
			await page.getByRole('button', { name: 'Send Offer' }).click();

			expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ staffId: 'staff-3' }));
		});

		it('keeps radios at DOULA_RADIOS_MAX Doulas', async () => {
			await setup({ doulas: employees(DOULA_RADIOS_MAX) });

			await chooseSomeoneHere();

			await expect.element(page.getByRole('radio', { name: 'Doula Number0' })).toBeVisible();
		});

		it('refuses a send with no answer, against the question and linked to its first option', async () => {
			const { container, onCreate } = await setup();

			await fillFactsAndSend();

			expect(onCreate).not.toHaveBeenCalled();
			await expect
				.element(page.getByRole('link', { name: 'Select who to offer this work to' }))
				.toHaveAttribute('href', '#offer-target-staff');
			await expect
				.element(page.getByRole('group', { name: 'Offer this work to' }))
				.toHaveTextContent('Select who to offer this work to');
			expect(danglingSummaryTargets(container)).toEqual([]);
		});

		it('opens with nothing chosen again once an Offer is away', async () => {
			await setup();

			await chooseSomeoneHere();
			await page.getByLabelText('Dana Okafor').click();
			await fillFactsAndSend();
			await openForm();

			await expect.element(page.getByLabelText('General area')).toHaveValue('');
			await expect.element(page.getByRole('radio', { name: 'Someone already at this Practice' })).not.toBeChecked();
			expect(page.getByRole('group', { name: 'Doula', exact: true }).elements()).toHaveLength(0);
		});
	});
});

describe('a refusal of every Offer (#3000)', () => {
	it.each([false, true])('says why and offers no form to open or to fill (form open: %s)', async (isFormOpen) => {
		await render(OfferSection, {
			timeZone: 'America/New_York',
			offers: [],
			doulas: [contractor],
			onCreate: vi.fn(),
			onWithdraw: vi.fn(),
			onBook: vi.fn(),
			onShow: vi.fn(),
			onFamilyMet: vi.fn(),
			onNewDay: vi.fn(),
			createRefusal: 'This Client was erased, so this work cannot be offered.',
			isFormOpen
		});

		await expect.element(page.getByText('This Client was erased, so this work cannot be offered.')).toBeVisible();
		expect(page.getByRole('button', { name: 'Offer this work' }).elements()).toHaveLength(0);
		expect(page.getByRole('heading', { name: 'Offer this work' }).elements()).toHaveLength(0);
	});
});

const cards = () => page.getByRole('listitem').elements().map((card) => card.textContent);

describe('who gets this work (#4289)', () => {
	const day = (month: number, date: number) => `${YEAR}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
	const familyPick = { familyDecidesBy: day(8, 20), dayPassed: false, canSetNewDay: false };
	const lena: Offer = {
		...openOffer,
		offerId: 'o-lena',
		state: 'available',
		targetName: 'Lena Vasquez',
		targetStaffId: 'staff-1',
		getsWork: 'family_pick',
		familyDecidesBy: familyPick.familyDecidesBy,
		expiresAt: `${YEAR}-08-21T04:00:00Z`,
		availableOn: day(8, 3)
	};
	const imani: Offer = { ...lena, offerId: 'o-imani', targetName: 'Imani Brooks', targetStaffId: 'staff-2' };
	const asked: Offer = { ...lena, offerId: 'o-noor', targetName: 'Noor Aziz', state: 'offered', availableOn: undefined, expiresAt: `${YEAR}-08-08T00:00:00Z` };
	const pane = { getsWork: 'family_pick' as const, familyPick, isFormOpened: false };

	it('asks with neither answer chosen, and refuses a send without one', async () => {
		const { container, onCreate } = await setup();
		for (const name of ['First Doula to say yes', 'The Doula the family picks']) {
			await expect.element(page.getByRole('radio', { name })).not.toBeChecked();
		}
		expect(page.getByLabelText('Family decides by').elements()).toHaveLength(0);

		await page.getByRole('button', { name: 'Send Offer' }).click();

		await expect.element(page.getByRole('link', { name: 'Select who gets this work' })).toBeVisible();
		expect(danglingSummaryTargets(container)).toEqual([]);
		expect(onCreate).not.toHaveBeenCalled();
	});

	it('asks for the day only for the Doula the family picks, and sends both', async () => {
		const { container, onCreate } = await setup();
		await chooseSomeoneHere();
		await page.getByLabelText('Dana Okafor').click();
		await fillFacts();
		await page.getByLabelText('The Doula the family picks').click();
		await page.getByRole('button', { name: 'Send Offer' }).click();
		await expect.element(page.getByRole('link', { name: 'Enter the day the family decides by' })).toBeVisible();
		expect(danglingSummaryTargets(container)).toEqual([]);

		await page.getByLabelText('Family decides by').fill('2027-01-08');
		await page.getByRole('button', { name: 'Send Offer' }).click();

		await vi.waitFor(() => expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ getsWork: 'family_pick', familyDecidesBy: '2027-01-08' })));
	});

	it('shows the answer the live Offers carry and does not ask again', async () => {
		const onCreate = vi.fn<(offer: NewOffer) => Promise<void>>(async () => {});
		await setup({ ...pane, offers: [lena], isFormOpened: true, onCreate });
		const dialog = page.getByRole('dialog', { name: 'Offer this work' });
		await expect.element(dialog.getByText('The Doula the family picks')).toBeVisible();
		await expect.element(dialog.getByText(`Aug 20, ${YEAR}`)).toBeVisible();
		expect(dialog.getByRole('group', { name: 'Who gets this work?' }).elements()).toHaveLength(0);

		await chooseSomeoneHere();
		await page.getByLabelText('Dana Okafor').click();
		await page.getByLabelText('General area').fill('North side');
		await page.getByLabelText('Due date').fill('2027-01-04');
		await page.getByRole('button', { name: 'Send Offer' }).click();

		await vi.waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
		expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty('getsWork');
	});

	it('aims a refusal of the answer at what is on the page, asked or shown', async () => {
		const refusal = new RefusalError('Refused', { getsWork: 'This work already goes to the Doula the family picks' }, 409, 'CONFLICT');
		const { container } = await setup({ ...pane, offers: [lena], isFormOpened: true, onCreate: vi.fn().mockRejectedValue(refusal) });
		await chooseSomeoneHere();
		await page.getByLabelText('Dana Okafor').click();
		await page.getByLabelText('General area').fill('North side');
		await page.getByLabelText('Due date').fill('2027-01-04');
		await page.getByRole('button', { name: 'Send Offer' }).click();

		await expect.element(page.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
		expect(danglingSummaryTargets(container)).toEqual([]);
	});

	it("puts the family's pick first, then who is available, then who has not answered", async () => {
		await setup({ ...pane, offers: [asked, imani, { ...lena, isFamilyPick: true, isShown: true, familyMetOn: day(8, 10) }] });
		await expect.element(page.getByText('Family decides by Aug 20')).toBeVisible();
		const [first, second, third] = cards();
		expect(first).toMatch(/Available until Aug 20.*Lena Vasquez.*Family's pick.*Family met Aug 10.*Shown to the family/s);
		expect(second).toMatch(/Available until Aug 20.*Imani Brooks.*Not met yet/s);
		expect(third).toMatch(/Awaiting a decision until Aug 7.*Noor Aziz.*The Doula the family picks/s);
	});

	it('books whoever is pressed and says so', async () => {
		const { onBook } = await setup({ ...pane, offers: [{ ...lena, isFamilyPick: true }, imani] });
		await page.getByRole('button', { name: 'Book Imani Brooks' }).click();
		expect(onBook).toHaveBeenCalledWith('o-imani');
		await expect.element(page.getByRole('status').filter({ hasText: 'Imani Brooks booked' })).toHaveFocus();
	});

	it('hands on whether the family sees a Doula, and the day they met', async () => {
		const { onShow, onFamilyMet } = await setup({ ...pane, offers: [lena] });
		await page.getByRole('button', { name: 'Show to the family: Lena Vasquez' }).click();
		expect(onShow).toHaveBeenCalledWith('o-lena', true);
		await page.getByRole('button', { name: 'Family met Lena Vasquez' }).click();
		await page.getByLabelText('Date the family met Lena').fill(day(8, 10));
		await page.getByRole('button', { name: 'Save' }).click();
		await vi.waitFor(() => expect(onFamilyMet).toHaveBeenCalledWith('o-lena', day(8, 10)));
	});

	it('withdraws from a Doula who said yes with a title and two buttons', async () => {
		const { onWithdraw } = await setup({ ...pane, offers: [lena] });
		await page.getByRole('button', { name: 'Withdraw the Offer to Lena Vasquez' }).click();
		await expect.element(page.getByRole('heading', { name: 'Withdraw this Offer?' })).toBeVisible();
		expect(page.getByText(/can no longer accept this work/).elements()).toHaveLength(0);
		await page.getByRole('button', { name: 'Withdraw the Offer', exact: true }).click();
		expect(onWithdraw).toHaveBeenCalledWith('o-lena');
	});

	it('keeps a pick who dropped out in view as not available, beside who can be booked', async () => {
		const lost: Offer = { ...lena, state: 'declined', isFamilyPick: true, decidedAt: `${YEAR}-08-12T16:00:00Z`, declineReason: 'Another birth' };
		await setup({ ...pane, offers: [lost, imani] });
		expect(cards()[0]).toMatch(/Not available Aug 12.*Lena Vasquez.*Family's pick.*Another birth/s);
		await expect.element(page.getByRole('button', { name: 'Book Imani Brooks' })).toBeVisible();
		expect(page.getByRole('button', { name: 'Book Lena Vasquez' }).elements()).toHaveLength(0);
	});

	it('says who was booked and who was not chosen, with nothing left to press on them', async () => {
		const decidedAt = `${YEAR}-08-12T16:00:00Z`;
		await setup({
			offers: [{ ...imani, state: 'superseded', decidedAt }, { ...asked, state: 'superseded', decidedAt }, { ...lena, state: 'accepted', decidedAt }],
			isFormOpened: false
		});
		const [booked, notChosen, earlier] = cards();
		expect(booked).toMatch(/Booked Aug 12.*Lena Vasquez/s);
		expect(notChosen).toMatch(/Not chosen Aug 12.*Imani Brooks/s);
		expect(earlier).toMatch(/Another Doula booked Aug 12.*Noor Aziz/s);
		expect(page.getByRole('button').elements()).toHaveLength(1);
		expect(page.getByText('No Offer is open.').elements()).toHaveLength(0);
	});

	describe('once the day has passed', () => {
		const passed = { familyDecidesBy: day(8, 20), dayPassed: true, canSetNewDay: true };
		const expired: Offer[] = [{ ...lena, state: 'expired' }];

		it('says so and takes a new day', async () => {
			const { onNewDay } = await setup({ offers: expired, familyPick: passed, isFormOpened: false });
			await expect.element(page.getByText('Nobody booked by Aug 20')).toBeVisible();
			await page.getByRole('button', { name: 'Set a new day' }).click();
			await page.getByLabelText('Family decides by').fill(day(8, 28));
			await page.getByRole('button', { name: 'Save' }).click();
			await expect.element(page.getByRole('status')).toHaveTextContent('Family decides by Aug 28');
			expect(onNewDay).toHaveBeenCalledWith(day(8, 28));
		});

		it('returns focus to Set a new day on Cancel', async () => {
			await setup({ offers: expired, familyPick: passed, isFormOpened: false });
			await page.getByRole('button', { name: 'Set a new day' }).click();
			await page.getByRole('button', { name: 'Cancel' }).click();
			await expect.element(page.getByRole('button', { name: 'Set a new day' })).toHaveFocus();
		});

		it('offers no new day where nobody can be asked again', async () => {
			await setup({ offers: expired, familyPick: { ...passed, canSetNewDay: false }, isFormOpened: false });
			await expect.element(page.getByText('Nobody booked by Aug 20')).toBeVisible();
			expect(page.getByRole('button', { name: 'Set a new day' }).elements()).toHaveLength(0);
		});
	});

	it('marks a Doula who already said yes in the picker', async () => {
		await setup({ ...pane, offers: [lena], isFormOpened: true });
		await chooseSomeoneHere();
		await expect.element(page.getByRole('radio', { name: 'Renata Alvarez (available until Aug 20)' })).toBeVisible();
	});
});
