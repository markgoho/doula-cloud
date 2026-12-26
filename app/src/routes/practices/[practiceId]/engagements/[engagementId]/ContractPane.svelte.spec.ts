import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { PREVIOUS_CONTRACT_PDF_NOTICE } from '#lib/components/molecules/ContractStatus.types.js';
import { REMIND_WITHHELD_WORDS, type Contract, type RemindWithheld } from '#lib/contract.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { componentOf } from '#testing/componentOf.js';
import { contractPaneSection, draftOf } from '#testing/contractSection.js';
import { defined } from '#testing/defined.js';
import { loadFailure, type PaneSetup } from '#testing/sectionPane.js';
import ContractPaneComponent from './ContractPane.svelte';
import type { Properties } from './ContractPane.types.js';
import { contract as signed, session } from './page.fixture.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const ContractPane = componentOf<Properties>(ContractPaneComponent);

const inviteControl = createRawSnippet(() => ({ render: () => '<button type="button">Invite to sign in</button>' }));
const inviteRefusal = createRawSnippet(() => ({ render: () => '<span></span>' }));
const blockedAddress = createRawSnippet(() => ({ render: () => '<p>Email address blocked</p>' }));
const inviteResult = createRawSnippet(() => ({ render: () => '<span></span>' }));

const reachable: Properties['invite'] = {
	firstName: 'Anne-Marie',
	signIn: { state: 'signedIn', offer: 'none' },
	canReach: true
};

async function setup({ section, properties }: PaneSetup<Properties> = {}) {
	await page.viewport(1280, 900);
	await render(ContractPane, {
		section: contractPaneSection(section),
		session,
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		clientName: 'Anne-Marie Ochieng-Whitfield',
		canAddCare: true,
		invite: reachable,
		inviteControl,
		inviteRefusal,
		blockedAddress,
		inviteResult,
		loadFailure,
		...properties
	});
}

const button = (name: string) => page.getByRole('button', { name, exact: true });
const create = () => button('Make a Contract');
const send = () => button('Send Contract');
const download = () => button('Download signed PDF');
const rateLink = () => page.getByRole('link', { name: 'Set the birth rate' });

describe('the Contract pane before there is a Contract', () => {
	it('says it is loading until the first read settles', async () => {
		await setup({ section: { isRead: false } });

		await expect.element(page.getByRole('status', { name: 'Loading the Contract' })).toBeVisible();
		expect(create().elements()).toHaveLength(0);
	});

	it('offers the read again where the Contract could not be read', async () => {
		const load = vi.fn(async () => {});
		await setup({ section: { contract: undefined, isUnread: true, load } });

		await button("Couldn't load the Contract").click();

		expect(load).toHaveBeenCalled();
		expect(create().elements()).toHaveLength(0);
	});

	it('offers a Draft to create', async () => {
		const make = vi.fn(async () => {});
		await setup({ section: { contract: undefined, create: make } });

		await create().click();

		expect(make).toHaveBeenCalled();
	});

	it('links an Owner or Admin to the rate that is missing (#1885)', async () => {
		await setup({ section: { contract: undefined, isRateMissing: true, canCreate: false } });

		await expect.element(page.getByText("Your Practice has no birth rate yet, so you can't make a Contract.")).toBeVisible();
		await expect.element(rateLink()).toHaveAttribute('href', '/practices/practice-1/settings/rates?engagement=engagement-1');
		expect(create().elements()).toHaveLength(0);
	});

	it('tells a Doula who can set the rate, with no link (#1885)', async () => {
		await setup({ section: { contract: undefined, isRateMissing: true, canCreate: false, canDecide: false } });

		await expect.element(page.getByText(/Ask an owner or admin to set one\.$/)).toBeVisible();
		expect(rateLink().elements()).toHaveLength(0);
		expect(create().elements()).toHaveLength(0);
	});

	it.each([
		['before there is a Contract', undefined],
		['beside a voided one', { ...signed, status: 'voided' as const }]
	])('offers the rates again where they could not be read %s, and creates none', async (_name, contract) => {
		const loadRates = vi.fn(async () => {});
		await setup({ section: { contract, isRatesUnread: true, canCreate: false, loadRates } });

		await button("Couldn't load the rates").click();

		expect(loadRates).toHaveBeenCalled();
		expect(create().elements()).toHaveLength(0);
	});

	it('shows why a Draft was refused', async () => {
		await setup({ section: { contract: undefined, error: 'a Contract that is not voided already exists' } });

		await expect.element(page.getByText('a Contract that is not voided already exists')).toBeVisible();
	});

	it('shows a contractor their own fee and terms (#2003, #2269)', async () => {
		await setup({
			section: { contract: undefined, canDecide: false, canReadMoney: false },
			properties: { yourFee: { amountCents: 45_000, acceptedOn: '2026-10-27', terms: 'Backup for the birth.' } }
		});

		await expect.element(page.getByRole('heading', { name: 'Your fee' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: "The Client's Contract" })).toBeVisible();
		await expect.element(page.getByText('$450.00')).toBeVisible();
		await expect.element(page.getByText(/^You accepted the Offer on Oct 27/)).toBeVisible();
		await expect.element(page.getByText('Backup for the birth.')).toBeVisible();
	});

	it('draws no fee for a reader with none', async () => {
		await setup();

		expect(page.getByText('Your fee').elements()).toHaveLength(0);
	});
});

describe('the Contract pane on a Draft', () => {
	it('shows the status, the price and the hours, with no field and the text closed (#2004, #4282)', async () => {
		await setup({
			section: { price: '$4,500.00', contract: draftOf({ terms: [{ label: 'Postpartum hours', value: '100 hours at $45.00 an hour' }] }) }
		});
		await expect.element(page.getByText('100 hours at $45.00 an hour')).toBeVisible();

		await expect.element(page.getByText('Not sent yet')).toBeVisible();
		await expect.element(page.getByText('$4,500.00')).toBeVisible();
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
		await expect.element(button('Read the Contract text')).toBeVisible();
	});

	it('renders the prose with merge values substituted (#258)', async () => {
		await setup();

		await button('Read the Contract text').click();

		await expect
			.element(page.getByText(`between ${signed.values.practice_name} and ${signed.values.client_name}`, { exact: false }))
			.toBeVisible();
	});

	it('sends a Draft with nothing to fill in (#1776)', async () => {
		const sendIt = vi.fn(async () => {});
		const prose = 'This agreement has no fields to fill in.';
		await setup({
			section: { contract: draftOf({ prose, mergeFields: [], values: {} }), editableFields: [], canChange: false, send: sendIt }
		});

		await button('Read the Contract text').click();
		await expect.element(page.getByText(prose)).toBeVisible();
		await send().click();

		expect(sendIt).toHaveBeenCalled();
		expect(button('Change the Draft Contract').elements()).toHaveLength(0);
	});

	it('withholds Send and names the blank fields (#258)', async () => {
		await setup({ section: { missingFields: ['practice_name'] } });

		await expect
			.element(page.getByText('Fill in every merge field before sending the Contract. Missing: Practice name.'))
			.toBeVisible();
		expect(send().elements()).toHaveLength(0);
	});

	it('withholds Send while the Client cannot be reached, and offers the invite (#255)', async () => {
		await setup({ properties: { invite: { ...reachable, signIn: { state: 'lapsed', offer: 'new' }, canReach: false, draftBlock: 'Invite this Client first.' } } });

		await expect.element(page.getByText('Invite this Client first.')).toBeVisible();
		await expect.element(button('Invite to sign in')).toBeVisible();
		expect(send().elements()).toHaveLength(0);
	});

	it.each<[string, Properties['invite']['signIn']]>([
		['has no email address', { state: 'noEmail', offer: 'none' }],
		['signs in through another record', { state: 'otherRecord', offer: 'again' }]
	])('offers the invite only where it can be sent: the Client %s', async (_name, signIn) => {
		const invite = { ...reachable, signIn, canReach: false, draftBlock: 'It cannot be sent.' };
		await setup({ properties: { invite } });

		await expect.element(page.getByText('It cannot be sent.')).toBeVisible();
		expect(button('Invite to sign in').elements()).toHaveLength(0);
	});

	it.each([
		['withholds Send', false, 0],
		['still sends where an open invite can be accepted', true, 1]
	])('says a blocked address is blocked, offers no invite, and %s (#4117)', async (_name, canReach, count) => {
		await setup({ properties: { invite: { ...reachable, signIn: { state: 'blocked', offer: 'none' }, canReach } } });

		await expect.element(page.getByText('Email address blocked')).toBeVisible();
		expect(button('Invite to sign in').elements()).toHaveLength(0);
		expect(send().elements()).toHaveLength(count);
	});

	it('changes the merge fields as a form that saves or cancels (#2004)', async () => {
		const changeValue = vi.fn();
		const cancelForm = vi.fn();
		const save = vi.fn(async (event: SubmitEvent) => event.preventDefault());
		await setup({ section: { isFormOpen: true, draft: draftOf().values, changeValue, cancelForm, save } });

		await expect.element(page.getByRole('heading', { level: 3, name: 'Change the Draft Contract' })).toHaveFocus();
		await page.getByLabelText('Scope of service').fill('Two Visits');
		await button('Save Contract').click();
		await button('Cancel').click();

		expect(changeValue).toHaveBeenCalledWith('scope_of_service', 'Two Visits');
		expect(save).toHaveBeenCalled();
		expect(cancelForm).toHaveBeenCalled();
	});

	it('asks how the care is sold before there is a Draft, and says what was not answered (#4282)', async () => {
		const changeTerms = vi.fn();
		await setup({
			section: {
				contract: undefined,
				isFormOpen: true,
				isStarting: true,
				termsOffer: { soldBy: ['price', 'hour'], hasOvernight: false },
				formErrors: [{ message: 'Select how this care is sold', targetId: 'contract-sold-by-price' }],
				changeTerms
			}
		});

		await expect.element(page.getByRole('heading', { level: 3, name: 'Make a Contract' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Select how this care is sold' })).toHaveAttribute('href', '#contract-sold-by-price');
		expect(page.getByLabelText('Scope of service').elements()).toHaveLength(0);
		await page.getByRole('radio', { name: 'By the hour' }).click();
		await expect.element(create()).toBeVisible();

		expect(changeTerms).toHaveBeenCalledWith({ soldBy: 'hour' });
	});

	it('changes the hours of a Draft with no merge field (#4282)', async () => {
		await setup({
			section: {
				isFormOpen: true,
				editableFields: [],
				terms: { soldBy: 'hour', price: '', hours: '24', overnightHours: '', hourlyRate: '45.00', overnightRate: '' },
				termsOffer: { soldBy: ['hour'], hasOvernight: false }
			}
		});

		await expect.element(page.getByLabelText('Hours')).toHaveValue(24);
		await expect.element(page.getByText('$1,080.00')).toBeVisible();
		await expect.element(page.getByRole('textbox')).toHaveAccessibleName('Hourly rate, in dollars');
	});

	it('shows why a send was refused beside the Contract', async () => {
		await setup({ section: { error: 'the Client cannot be reached' } });

		await expect.element(page.getByText('the Client cannot be reached')).toBeVisible();
		await expect.element(send()).toBeVisible();
	});

	it('keeps the form open beside a refused save', async () => {
		await setup({ section: { isFormOpen: true, error: 'contract is no longer a draft' } });

		await expect.element(page.getByText('contract is no longer a draft')).toBeVisible();
		await expect.element(button('Save Contract')).toBeVisible();
	});

	it('returns focus to the opener after Cancel (#2103)', async () => {
		await setup({ section: { isOpenerRefocused: true } });

		await expect.element(button('Change the Draft Contract')).toHaveFocus();
	});

	it('names the signed PDF as an earlier Contract’s, under "Earlier Contract" (#1229)', async () => {
		await setup({
			section: { contract: draftOf({ hasSignedPdf: true, earlier: signed.earlier }), isEarlierPdf: true }
		});

		await expect.element(page.getByText(PREVIOUS_CONTRACT_PDF_NOTICE)).toBeVisible();
		expect(page.getByText(PREVIOUS_CONTRACT_PDF_NOTICE).elements()).toHaveLength(1);
		expect(download().elements()).toHaveLength(1);
		const heading = page.getByRole('heading', { name: 'Earlier Contract' }).element();
		expect(heading.compareDocumentPosition(download().element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('adds no notice on a plain Draft with no signed PDF (#1229)', async () => {
		await setup();

		expect(page.getByText(PREVIOUS_CONTRACT_PDF_NOTICE).elements()).toHaveLength(0);
	});
});

describe('the Contract pane once sent', () => {
	const sentLongAgo = { at: '2020-01-02T15:00:00Z', by: 'Dee Whitlock' };

	it('sends a reminder where the BFF says it may (#2951)', async () => {
		const remind = vi.fn(async () => {});
		await setup({ section: { contract: draftOf({ status: 'sent', sent: sentLongAgo, canRemind: true }), remind } });

		await button('Send a reminder').click();

		expect(remind).toHaveBeenCalled();
		await expect.element(page.getByRole('status').filter({ hasText: 'Reminder on its way to' })).toBeVisible();
	});

	it.each(Object.entries(REMIND_WITHHELD_WORDS))('says why Remind is withheld: %s (#2981)', async (reason, words) => {
		await setup({
			section: { contract: draftOf({ status: 'sent', sent: sentLongAgo, remindWithheld: reason as RemindWithheld }) }
		});

		await expect.element(page.getByText(words.sentence)).toBeVisible();
		expect(button('Send a reminder').elements()).toHaveLength(0);
	});
});

describe('taking back a sent Contract (#4718)', () => {
	const sent: Contract = { ...signed, status: 'sent', signed: undefined };

	it('is offered to an Owner or Admin', async () => {
		const takeBack = vi.fn(async () => {});
		await setup({ section: { contract: sent, takeBack } });

		await button('Take this Contract back').click();
		await button('Take it back').click();

		expect(takeBack).toHaveBeenCalledOnce();
	});

	it('is not offered to a Doula', async () => {
		await setup({ section: { contract: sent, canDecide: false } });

		expect(button('Take this Contract back').elements()).toHaveLength(0);
	});
});

describe('the Contract pane once signed, by role', () => {
	const [first] = defined(signed.voidRequests);
	const request = defined(first);

	it('gives an Owner or Admin the void and both answers to a request', async () => {
		const voidContract = vi.fn(async () => {});
		await setup({ section: { contract: signed, voidContract } });

		await expect.element(button('Decline')).toBeVisible();
		await button('Void this Contract').click();
		await button('Void this Contract').click();

		expect(voidContract).toHaveBeenCalled();
		expect(button('Ask an Owner or Admin to void this Contract').elements()).toHaveLength(0);
	});

	it('leads the void to its own page where an Invoice is open (#4433)', async () => {
		const openInvoices = [
			{ id: 'invoice-1', reference: 'INV-0001', status: 'open' as const, amountCents: 5000, dueOn: '2099-01-05', paymentProcessing: false }
		];
		await setup({ section: { contract: { ...signed, openInvoices } } });

		await expect
			.element(page.getByRole('link', { name: 'Void this Contract' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1/void-contract');
	});

	it('lets a Doula ask, and neither void nor answer', async () => {
		const requestVoid = vi.fn(async () => {});
		await setup({ section: { contract: { ...signed, voidRequests: [] }, canDecide: false, requestVoid } });

		await button('Ask an Owner or Admin to void this Contract').click();
		await page.getByLabelText('Reason').fill('Moved away');
		await button('Send request').click();

		expect(requestVoid).toHaveBeenCalledWith('Moved away');
		expect(button('Void this Contract').elements()).toHaveLength(0);
	});

	it('shows a Doula an open request with no answer to give', async () => {
		await setup({ section: { contract: signed, canDecide: false } });

		await expect.element(page.getByText(request.requestedByName, { exact: true })).toBeVisible();
		expect(button('Decline').elements()).toHaveLength(0);
	});

	it('offers the signed PDF to a reader of money, and says when it cannot be fetched', async () => {
		const downloadSignedPdf = vi.fn(async () => {
			throw new Error("The signed copy can't be found");
		});
		await setup({ section: { contract: signed, downloadSignedPdf } });

		await download().click();

		await expect.element(page.getByRole('alert')).toHaveTextContent("The signed copy can't be found");
	});

	it('offers a contractor no PDF, and says which words are their terms (#2958)', async () => {
		await setup({ section: { contract: signed, canDecide: false, canReadMoney: false } });

		expect(download().elements()).toHaveLength(0);
		await expect.element(button('Read the Client’s Contract text')).toBeVisible();
		await button('Read the Client’s Contract text').click();
		await expect.element(page.getByText(/^This is the Contract the Client signs/)).toBeVisible();
	});

	it('keeps the Contracts a voided one replaced under their own anchors (#2958)', async () => {
		await setup({ section: { contract: signed } });

		const [replaced] = defined(signed.earlier);
		const voidedBy = defined(replaced).voidedBy;
		await expect.element(page.getByText(new RegExp(`Jul 2(, 2026)? by ${voidedBy}`))).toBeVisible();
	});
});

describe('the Contract pane with added hours (#4284)', () => {
	const addedHours = [
		{ id: 'added-1', state: 'agreed', minutes: 600, amountCents: 45_000, added: { at: '2026-12-20T15:00:00Z', by: 'Dee Whitlock' }, agreed: { at: '2026-12-22T15:00:00Z', by: 'Camille Boyd' }, terms: [] },
		{ id: 'added-2', state: 'withdrawn', minutes: 300, added: { at: '2026-12-21T15:00:00Z', by: 'Dee Whitlock' }, terms: [] }
	] satisfies Contract['addedHours'];

	it('lists what was agreed, with its signed PDF', async () => {
		const fetchAddedHoursPdf = vi.fn().mockResolvedValue(new Blob(['PDF']));
		await setup({ section: { price: '$1,530.00', contract: { ...signed, addedHours }, fetchAddedHoursPdf } });

		await expect.element(page.getByRole('heading', { name: 'Added care' })).toBeVisible();
		await expect.element(page.getByText('Price with added care')).toBeVisible();
		expect(page.getByText('5 more hours').elements()).toHaveLength(0);
		await page.getByRole('button', { name: 'Download (PDF), 10 more hours' }).click();
		expect(fetchAddedHoursPdf).toHaveBeenCalledWith('added-1');
	});

	it('gives a contractor no PDF', async () => {
		await setup({ section: { contract: { ...signed, addedHours }, canReadMoney: false } });

		await expect.element(page.getByText('10 more hours')).toBeVisible();
		expect(page.getByRole('button', { name: /^Download \(PDF\)/ }).elements()).toHaveLength(0);
	});
});

describe('the Contract pane once voided', () => {
	const voided = { ...signed, status: 'voided' as const, voided: { at: '2025-08-25T15:00:00Z', by: 'Dee Whitlock' } };

	it('offers the next Draft beside it (#2260)', async () => {
		const make = vi.fn(async () => {});
		await setup({ section: { contract: voided, create: make } });

		await expect.element(page.getByText('Aug 25, 2025 by Dee Whitlock')).toBeVisible();
		await create().click();

		expect(make).toHaveBeenCalled();
	});

	it('withholds it with the reason where the kind has no rate (#2260)', async () => {
		await setup({ section: { contract: voided, isRateMissing: true, canCreate: false } });

		await expect.element(page.getByText("Your Practice has no birth rate yet, so you can't make a Contract.")).toBeVisible();
		expect(create().elements()).toHaveLength(0);
	});

	it.each([
		['offers the signed PDF that still exists', true, 1],
		['offers none where it was never signed', false, 0]
	])('%s (#1119)', async (_name, hasSignedPdf, count) => {
		await setup({ section: { contract: { ...voided, hasSignedPdf } } });

		await expect.element(page.getByText('Aug 25, 2025 by Dee Whitlock')).toBeVisible();
		expect(download().elements()).toHaveLength(count);
	});
});

describe('the Contract pane with no Contract and a Client who cannot sign yet (#2146)', () => {
	const invite: Properties['invite'] = { ...reachable, canReach: false, block: 'Invite this Client first.' };

	it('says the Client has no sign-in yet, with the invite beside Create', async () => {
		await setup({ section: { contract: undefined }, properties: { invite: { ...invite, signIn: { state: 'neverInvited', offer: 'new' } } } });

		await expect.element(page.getByText('No Contract yet. Anne-Marie has no sign-in yet.')).toBeVisible();
		await expect.element(button('Invite to sign in')).toBeVisible();
		await expect.element(create()).toBeVisible();
	});

	it('says why in a notice where no invite can be sent and nothing can be created', async () => {
		await setup({
			section: { contract: undefined, canCreate: false },
			properties: { invite: { ...invite, signIn: { state: 'noEmail', offer: 'none' } } }
		});

		await expect.element(page.getByText('Invite this Client first.')).toBeVisible();
		expect(create().elements()).toHaveLength(0);
		expect(button('Invite to sign in').elements()).toHaveLength(0);
	});

	it('says a blocked address is blocked, with Create and no invite (#4117)', async () => {
		await setup({
			section: { contract: undefined },
			properties: { invite: { ...reachable, signIn: { state: 'blocked', offer: 'none' }, canReach: false } }
		});

		await expect.element(page.getByText('Email address blocked')).toBeVisible();
		await expect.element(create()).toBeVisible();
		expect(button('Invite to sign in').elements()).toHaveLength(0);
	});
});
