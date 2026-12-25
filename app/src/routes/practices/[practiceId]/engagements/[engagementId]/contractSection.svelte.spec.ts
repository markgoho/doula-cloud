import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { contractScreen, draftOf } from '#testing/contractSection.js';
import { defined } from '#testing/defined.js';
import type { Contract } from '#lib/contract.js';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import { noteWrite } from '#lib/heldReads.svelte.js';
import type { PostpartumHoursCard, Rate } from '#lib/rates.js';
import { jsonResponse } from '#lib/testResponse.js';
import { sent, settle } from '#testing/sectionCalls.js';
import { sectionFacts } from '#testing/sectionFacts.js';
import { ContractSection, type ContractScreen } from './contractSection.svelte.js';
import { contract as signed, detail, session } from './page.fixture.js';
import type { LineState } from './sectionLines.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

const base = '/api/practices/practice-1';
const path = `${base}/engagements/engagement-1/contract`;
const rates = `${base}/rates`;

const birthRate: Rate[] = [{ kind: 'birth', amountCents: 150_000 }, { kind: 'postpartum' }];
const noRates: Rate[] = [{ kind: 'birth' }, { kind: 'postpartum' }];
const voided: Contract = { ...signed, status: 'voided' };

type Answer = (path: string, init?: RequestInit) => Response | Promise<Response> | undefined;

interface SetupOptions {
	stored?: Contract;
	rateCard?: Rate[];
	hours?: PostpartumHoursCard;
	engagement?: Partial<EngagementSummary>;
	answer?: Answer;
	screen?: Partial<ContractScreen>;
}

function setup({ stored = draftOf(), rateCard = birthRate, hours = {}, engagement, answer, screen }: SetupOptions = {}) {
	apiFetchWithSession.mockImplementation(async (asked: string, init?: RequestInit) => {
		const overridden = await answer?.(asked, init);
		if (overridden) return overridden;
		return jsonResponse(asked === rates ? { rates: rateCard, postpartumHours: hours } : stored);
	});
	const current: EngagementSummary = { ...detail, kind: 'birth', hasContract: true, ...engagement };
	const { facts, changed, acted } = sectionFacts(current);
	const section = new ContractSection(contractScreen({ facts, acted, ...screen }));
	return { section, facts, changed, acted };
}

async function loaded(options?: SetupOptions) {
	const set = setup(options);
	await set.section.load();
	apiFetchWithSession.mockClear();
	return set;
}

const refusing = (suffix: string, message: string): Answer => (asked, init) =>
	init?.method && asked.endsWith(suffix) ? jsonResponse(message, 409) : undefined;

const submit = () => new SubmitEvent('submit', { cancelable: true });

const asked = () => apiFetchWithSession.mock.calls.map(([called]) => called);

const wordsOf = (line: LineState) => ('words' in line ? line.words : '');

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite(`${base}/between-cases`);
});

describe('ContractSection reads', () => {
	it('reads the Contract, and no rates while one stands', async () => {
		const { section } = setup();
		expect(section.isRead).toBe(false);
		expect(section.line).toEqual({ pending: true });

		await section.load();

		expect(asked()).toEqual([path]);
		expect(section.isRead).toBe(true);
		expect(section.status).toBe('draft');
		expect(section.line).toEqual({ words: 'Draft, not sent', tone: 'warning' });
		expect(section.price).toBe(defined(signed.values.price));
		expect(section.termsOffer.soldBy).toEqual([]);
		expect(section.canChange).toBe(true);
		expect(section.editableFields).not.toContain('price');
		expect(section.missingFields).toEqual([]);
		expect(section.canCreate).toBe(false);
		expect(section.isRateMissing).toBe(false);
	});

	it('asks for no Contract where the Engagement has none, and reads the rates', async () => {
		const { section } = setup({ engagement: { hasContract: false } });

		await section.load();

		expect(asked()).toEqual([rates]);
		expect(section.isRead).toBe(true);
		expect(section.line).toEqual({ words: 'None yet' });
		expect(section.canCreate).toBe(true);
		expect(section.missingFields).toEqual([]);
		expect(section.editableFields).toEqual([]);
		expect(section.price).toBeUndefined();
		expect(section.isEarlierPdf).toBe(false);
	});

	it('says there is no rate for the kind of care', async () => {
		const { section } = setup({ engagement: { hasContract: false }, rateCard: noRates });

		await section.load();

		expect(section.kind).toBe('birth');
		expect(section.isRateMissing).toBe(true);
		expect(section.canCreate).toBe(false);
	});

	it('moves the block with the kind of care, with no second read', async () => {
		const { section, facts } = setup({ engagement: { hasContract: false } });
		await section.load();
		apiFetchWithSession.mockClear();

		await facts.changed('planChanged', { kind: 'postpartum' });

		expect(section.isRateMissing).toBe(true);
		expect(section.canCreate).toBe(false);
		expect(asked()).not.toContain(rates);
	});

	it('creates none for an erased Client', async () => {
		const { section } = setup({ engagement: { hasContract: false, clientStanding: 'erased' } });

		await section.load();

		expect(section.canCreate).toBe(false);
	});

	it('says the rates could not be read, and creates none until a retry reads them', async () => {
		let answer: Response | Promise<Response> | undefined = jsonResponse('rates are down', 500);
		const { section } = setup({
			engagement: { hasContract: false },
			answer: (called) => (called === rates ? answer : undefined)
		});

		await section.load();

		expect(section.isRatesUnread).toBe(true);
		expect(section.canCreate).toBe(false);

		const retried = Promise.withResolvers<Response>();
		answer = retried.promise;
		const retrying = section.loadRates();

		expect(section.isRatesUnread).toBe(true);
		expect(section.canCreate).toBe(false);

		retried.resolve(jsonResponse('rates are still down', 500));
		await retrying;

		expect(section.isRatesUnread).toBe(true);
		expect(section.canCreate).toBe(false);

		answer = undefined;
		await section.loadRates();

		expect(section.isRatesUnread).toBe(false);
		expect(section.canCreate).toBe(true);
	});

	it('says the Contract could not be read, never that there is none, and reads it again on request', async () => {
		let isDown = true;
		const { section } = setup({
			answer: () => (isDown ? jsonResponse('contract is down', 500) : undefined)
		});

		await section.load();

		expect(section.isUnread).toBe(true);
		expect(section.error).toBe(SERVICE_PROBLEM);
		expect(wordsOf(section.line)).toMatch(/couldn't be read/i);

		isDown = false;
		await section.load();

		expect(section.isUnread).toBe(false);
		expect(section.status).toBe('draft');
	});

	it.each<[string, Contract, string]>([
		['signed', { ...signed, voidRequests: [] }, 'Signed '],
		['signed with a void asked for', signed, 'Void requested'],
		['sent', draftOf({ status: 'sent', sent: signed.sent }), 'Sent '],
		['voided', voided, 'Voided']
	])('words the line for a Contract that is %s', async (_name, stored, words) => {
		const { section } = await loaded({ stored });

		expect(wordsOf(section.line).startsWith(words)).toBe(true);
	});

	it('names a blank merge field, which holds Send back', async () => {
		const { section } = await loaded({ stored: draftOf({ values: { ...signed.values, practice_name: '' } }) });

		expect(section.missingFields).toEqual(['practice_name']);
	});

	it.each([
		['draws what it last read, then the new answer', false, 'sent'],
		['draws what it last read while the new read is out, but not over an open form', true, 'draft']
	])('%s', async (_name, isFormOpen, status) => {
		await loaded();
		const answered = Promise.withResolvers<Response>();
		const { section } = setup({ answer: () => answered.promise });

		await section.load();
		expect(section.status).toBe('draft');
		if (isFormOpen) section.openForm();
		answered.resolve(jsonResponse(draftOf({ status: 'sent' })));
		await settle();

		expect(section.status).toBe(status);
	});

	it.each<[string, Contract, boolean]>([
		['a Draft beside an earlier one with a signed PDF', draftOf({ hasSignedPdf: true, earlier: signed.earlier }), true],
		['a sent one beside an earlier one', draftOf({ status: 'sent', hasSignedPdf: true, earlier: signed.earlier }), true],
		['a Draft with no earlier one', draftOf({ hasSignedPdf: true, earlier: undefined }), false],
		['a signed one', signed, false]
	])('knows whose the signed PDF is on %s', async (_name, stored, isEarlier) => {
		const { section } = await loaded({ stored });

		expect(section.isEarlierPdf).toBe(isEarlier);
	});

	it.each([
		['an Owner', ['owner'], false, true, true],
		['an Admin', ['admin'], false, true, true],
		['an employed Doula', ['doula'], false, false, true],
		['a contractor Doula', ['doula'], true, false, false]
	])('lets %s decide and read money by role', (_name, roles, isContractor, canDecide, canReadMoney) => {
		const { section } = setup({
			screen: { session: () => ({ ...contractScreen({ facts: setup().facts }).session(), roles, isContractor }) }
		});

		expect(section.canDecide).toBe(canDecide);
		expect(section.canReadMoney).toBe(canReadMoney);
	});
});

describe('ContractSection writes', () => {
	it('creates a Draft and opens it where something is blank, then says the Contract changed', async () => {
		const stored = draftOf({ values: { ...draftOf().values, engagement_end_date: '' } });
		const { section, changed, acted } = await loaded({ engagement: { hasContract: false }, stored });

		await section.create();

		expect(sent()[0]).toEqual(['POST', path, undefined]);
		expect(section.isFormOpen).toBe(true);
		expect(section.draft).toEqual(stored.values);
		expect(acted.clear).toHaveBeenCalled();
		expect(changed).toHaveBeenCalledWith('contractChanged');
	});

	it('creates a Draft with nothing to fill in without opening a form', async () => {
		const { section } = await loaded({
			engagement: { hasContract: false },
			stored: draftOf({ mergeFields: [], values: {} })
		});

		await section.create();

		expect(section.isFormOpen).toBe(false);
	});

	it('cancels a change and keeps what was saved', async () => {
		const { section } = await loaded();
		section.openForm();
		section.changeValue('scope_of_service', 'Something else');

		section.cancelForm();

		expect(section.isFormOpen).toBe(false);
		expect(section.isOpenerRefocused).toBe(true);
		section.openForm();
		expect(section.draft.scope_of_service).toBe(draftOf().values.scope_of_service);
		expect(section.isOpenerRefocused).toBe(false);
	});

	it('saves the edited fields without the price, closes the form and says so', async () => {
		const { section, changed, acted } = await loaded();
		section.openForm();
		section.changeValue('scope_of_service', 'Two Visits');

		await section.save(submit());

		const [method, , body] = defined(sent()[0]);
		expect(method).toBe('PUT');
		expect(body).toMatchObject({ values: { scope_of_service: 'Two Visits' } });
		expect((body as { values: object }).values).not.toHaveProperty('price');
		expect(section.isFormOpen).toBe(false);
		expect(acted.say).toHaveBeenCalledWith('Contract saved.');
		expect(changed).toHaveBeenCalledWith('contractChanged');
	});

	it('sends the Contract and says so', async () => {
		const { section, changed, acted } = await loaded({
			answer: (called) => (called.endsWith('/send') ? jsonResponse(draftOf({ status: 'sent' })) : undefined)
		});

		await section.send();

		expect(sent()[0]).toEqual(['POST', `${path}/send`, undefined]);
		expect(section.status).toBe('sent');
		expect(acted.say).toHaveBeenCalledWith('Contract sent.');
		expect(changed).toHaveBeenCalledWith('contractChanged');
	});

	it('sends once on a double press, and is busy while it is out', async () => {
		const answered = Promise.withResolvers<Response>();
		const { section } = await loaded({ answer: (called) => (called.endsWith('/send') ? answered.promise : undefined) });

		const first = section.send();
		const second = section.send();
		expect(section.isBusy).toBe(true);
		answered.resolve(jsonResponse(draftOf({ status: 'sent' })));
		await Promise.all([first, second]);

		expect(asked().filter((called) => called.endsWith('/send'))).toHaveLength(1);
		expect(section.isBusy).toBe(false);
	});

	it.each([
		['create', '/contract', (section: ContractSection) => section.create()],
		['save', '/contract', (section: ContractSection) => section.save(submit())],
		['send', '/send', (section: ContractSection) => section.send()]
	])('says why a %s was refused, and reports no change', async (_name, suffix, act) => {
		const { section, changed, acted } = await loaded({ answer: refusing(suffix, 'contract is no longer a draft') });

		await act(section);

		expect(section.error).toBe('contract is no longer a draft');
		expect(acted.say).not.toHaveBeenCalled();
		expect(changed).not.toHaveBeenCalled();
	});

	it('says there is a problem with the service when it fails to make a Contract, never its own words', async () => {
		const { section } = await loaded({
			engagement: { hasContract: false },
			answer: (_path, init) => (init?.method === 'POST' ? jsonResponse({ code: 'INTERNAL_ERROR', message: 'internal error' }, 500) : undefined)
		});

		await section.create();

		expect(section.error).toBe(SERVICE_PROBLEM);
	});

	it.each<[string, string, (section: ContractSection) => Promise<void>, unknown, string]>([
		['remind', '/remind', (section) => section.remind(), undefined, 'contractChanged'],
		['takeBack', '/take-back', (section) => section.takeBack(), undefined, 'contractChanged'],
		['void', '/void', (section) => section.voidContract(), undefined, 'contractVoided'],
		['ask to void', '/void-request', (section) => section.requestVoid('Moved away'), { reason: 'Moved away' }, 'contractChanged'],
		[
			'decline a void request',
			'/void-request/void-request-1/decline',
			(section) => section.declineVoidRequest('void-request-1', 'Still on'),
			{ reason: 'Still on' },
			'contractChanged'
		]
	])('takes the answer of a %s', async (_name, suffix, act, body, change) => {
		const { section, changed } = await loaded({
			stored: signed,
			answer: (called) => (called === `${path}${suffix}` ? jsonResponse(voided) : undefined)
		});

		await act(section);

		expect(sent()[0]).toEqual(['POST', `${path}${suffix}`, body]);
		expect(section.status).toBe('voided');
		expect(changed).toHaveBeenCalledExactlyOnceWith(change);
	});

	it.each<[string, (section: ContractSection) => Promise<void>]>([
		['remind', (section) => section.remind()],
		['takeBack', (section) => section.takeBack()],
		['void', (section) => section.voidContract()],
		['ask to void', (section) => section.requestVoid('Moved away')],
		['decline a void request', (section) => section.declineVoidRequest('void-request-1', 'Still on')]
	])('throws a refused %s to the Button that asked, and reports no change', async (_name, act) => {
		const { section, changed } = await loaded({ stored: signed, answer: refusing('', 'contract is not signed') });

		await expect(act(section)).rejects.toThrow('contract is not signed');
		expect(changed).not.toHaveBeenCalled();
		expect(section.status).toBe('signed');
	});

	it('writes nothing to void where there is no Contract', async () => {
		const { section, changed } = setup({ engagement: { hasContract: false } });

		await section.voidContract();
		await section.requestVoid('Moved away');
		await section.declineVoidRequest('void-request-1', 'Still on');

		expect(asked()).toEqual([]);
		expect(changed).not.toHaveBeenCalled();
	});

	it.each<[string, Contract, string[], string[]]>([
		['a Signed Contract, for who can void it', signed, ['owner'], [path]],
		['nothing for a Doula', signed, ['doula'], []],
		['nothing beside a voided one', voided, ['owner'], []]
	])('reads again after an Invoice changes: %s', async (_, stored, roles, reads) => {
		const { facts } = await loaded({ stored, screen: { session: () => ({ ...session, roles, isContractor: false }) } });

		await facts.changed('invoiceClosed');

		expect(asked().filter((called) => called === path)).toEqual(reads);
	});

	it('reads the rates after a void, and only once', async () => {
		const { section, changed } = await loaded({
			stored: signed,
			answer: (called) => (called.endsWith('/void') ? jsonResponse(voided) : undefined)
		});

		await section.voidContract();
		await section.voidContract();

		expect(changed).toHaveBeenCalledWith('contractVoided');
		expect(asked().filter((called) => called === rates)).toHaveLength(1);
		expect(section.canCreate).toBe(true);
	});

	it('reports a void as made when the rates cannot be read after it', async () => {
		const { section } = await loaded({
			stored: signed,
			answer: (called) => {
				if (called === rates) return jsonResponse('rates are down', 500);
				return called.endsWith('/void') ? jsonResponse(voided) : undefined;
			}
		});

		await section.voidContract();

		expect(section.status).toBe('voided');
		expect(section.error).toBe('');
		expect(section.isRatesUnread).toBe(true);
	});

	it('downloads the signed PDF', async () => {
		const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
		const { section } = setup({ answer: () => new Response(new Blob(['%PDF-1.4']), { status: 200 }) });

		await section.downloadSignedPdf();

		expect(asked()).toEqual([`${path}/pdf`]);
		expect(clicked).toHaveBeenCalled();
		clicked.mockRestore();
	});
});

const asDoula = (isContractor = false): Partial<ContractScreen> => ({
	session: () => ({ ...contractScreen({ facts: setup().facts }).session(), roles: ['doula'], isContractor })
});

const conflict = (): Response =>
	jsonResponse({ code: 'CONTRACT_CHANGED', message: 'This Contract changed while you had it open. Check it and save again.' }, 409);

describe('ContractSection on care sold by the hour (#4282)', () => {
	const bothWays: Rate[] = [{ kind: 'birth' }, { kind: 'postpartum', amountCents: 180_000 }];
	const noFlat: Rate[] = [{ kind: 'birth' }, { kind: 'postpartum' }];
	const postpartum = { kind: 'postpartum' as const };
	const byTheHour = draftOf({
		amountCents: 108_000,
		revision: '7',
		postpartumHours: { minutes: 1440, hourlyCents: 4500, included: false },
		terms: [{ label: 'Postpartum hours', value: '24 hours at $45.00 an hour' }]
	});

	it('asks how the care is sold before it creates, then creates with the answer', async () => {
		const { section, changed } = await loaded({
			engagement: { ...postpartum, hasContract: false },
			rateCard: bothWays,
			hours: { hourlyCents: 4500 },
			stored: { ...byTheHour, values: { ...byTheHour.values, engagement_end_date: '' } }
		});

		await section.create();
		expect(sent()).toEqual([]);
		expect(section.isStarting).toBe(true);
		expect(section.terms.soldBy).toBeUndefined();

		await section.save(submit());
		expect(section.formErrors).toEqual([{ message: 'Select how this care is sold', targetId: 'contract-sold-by-price' }]);
		expect(sent()).toEqual([]);

		section.changeTerms({ soldBy: 'hour', hours: '24' });
		await section.save(submit());

		expect(sent()[0]).toEqual(['POST', path, { terms: { soldBy: 'hour', minutes: 1440, hourlyCents: 4500 } }]);
		expect(section.isStarting).toBe(false);
		expect(section.isFormOpen).toBe(true);
		expect(section.formErrors).toEqual([]);
		expect(changed).toHaveBeenCalledWith('contractChanged');
	});

	it('closes the question where the new Draft has nothing to fill in', async () => {
		const { section } = await loaded({
			engagement: { ...postpartum, hasContract: false },
			rateCard: noFlat,
			hours: { hourlyCents: 4500 },
			stored: { ...byTheHour, mergeFields: [], values: {} }
		});
		expect(section.canCreate).toBe(true);
		expect(section.isRateMissing).toBe(false);

		await section.create();
		section.changeTerms({ hours: '24' });
		await section.save(submit());

		expect(section.isFormOpen).toBe(false);
		expect(section.canChange).toBe(true);
	});

	it('creates care sold at one price with nothing to ask', async () => {
		const { section } = await loaded({ engagement: { ...postpartum, hasContract: false }, rateCard: bothWays });

		await section.create();

		expect(sent()[0]).toEqual(['POST', path, undefined]);
	});

	it('leaves terms nobody touched out of what it saves (#4759)', async () => {
		const { section } = await loaded({ engagement: postpartum, hours: { hourlyCents: 4500 }, stored: byTheHour });
		section.openForm();
		section.changeValue('engagement_end_date', '2027-04-01');

		await section.save(submit());

		expect(defined(sent()[0])[2]).not.toHaveProperty('terms');
	});

	it('saves changed hours with the revision it read', async () => {
		const { section } = await loaded({ engagement: postpartum, rateCard: bothWays, hours: { hourlyCents: 5000 }, stored: byTheHour });
		section.openForm();
		expect(section.terms).toMatchObject({ soldBy: 'hour', hours: '24', hourlyRate: '45.00', price: '1800.00' });

		section.changeTerms({ hours: '30' });
		await section.save(submit());

		expect(defined(sent()[0])[2]).toMatchObject({ terms: { soldBy: 'hour', minutes: 1800, hourlyCents: 4500 }, revision: '7' });
	});

	it.each([
		['an employed Doula', false],
		['a contractor', true]
	])('sends no rate for %s', async (_name, isContractor) => {
		const { section } = await loaded({ engagement: postpartum, hours: { hourlyCents: 4500 }, stored: byTheHour, screen: asDoula(isContractor) });
		section.openForm();
		section.changeTerms({ hours: '30' });

		await section.save(submit());

		expect((defined(sent()[0])[2] as { terms: object }).terms).toEqual({ soldBy: 'hour', minutes: 1800 });
	});

	it('asks a Doula nothing about one price', async () => {
		const { section } = await loaded({ engagement: postpartum, rateCard: bothWays, screen: asDoula() });

		expect(section.termsOffer.soldBy).toEqual([]);
	});

	it('keeps what was typed over a Draft someone else changed, and saves over the new one', async () => {
		let stored = byTheHour;
		let isStale = true;
		const { section, changed } = await loaded({
			engagement: postpartum,
			hours: { hourlyCents: 4500 },
			answer: (called, init) => {
				if (called === rates) return;
				if (isStale && init?.method === 'PUT') {
					isStale = false;
					stored = {
						...byTheHour,
						revision: '8',
						values: { ...byTheHour.values, practice_name: 'Rooted Birth' },
						postpartumHours: { minutes: 1440, hourlyCents: 5000, included: false }
					};
					return conflict();
				}
				return jsonResponse(stored);
			}
		});
		section.openForm();
		section.changeTerms({ hours: '30' });
		section.changeValue('scope_of_service', 'Two Visits');

		await section.save(submit());

		expect(section.isFormOpen).toBe(true);
		expect(section.error).toMatch(/changed while you had it open/);
		expect(section.draft).toMatchObject({ practice_name: 'Rooted Birth', scope_of_service: 'Two Visits' });
		expect(section.terms).toMatchObject({ hours: '30', hourlyRate: '50.00' });
		expect(changed).not.toHaveBeenCalled();

		await section.save(submit());

		expect(sent().at(-1)?.[2]).toMatchObject({ revision: '8', terms: { minutes: 1800, hourlyCents: 5000 } });
		expect(section.isFormOpen).toBe(false);
	});

	it('closes the form over a Draft someone else sent', async () => {
		let status: Contract['status'] = 'draft';
		const { section } = await loaded({
			answer: (_called, init) => {
				if (init?.method !== 'PUT') return jsonResponse(draftOf({ status }));
				status = 'sent';
				return conflict();
			}
		});
		section.openForm();

		await section.save(submit());

		expect(section.isFormOpen).toBe(false);
		expect(section.status).toBe('sent');
	});

	it('puts a refusal beside the field it names', async () => {
		const { section } = await loaded({
			engagement: postpartum,
			hours: { hourlyCents: 4500 },
			stored: byTheHour,
			answer: (_called, init) =>
				init?.method === 'PUT' ? jsonResponse({ code: 'INVALID_ARGUMENT', message: 'refused', details: { minutes: 'Enter the hours' } }, 400) : undefined
		});
		section.openForm();

		await section.save(submit());

		expect(section.formErrors).toEqual([{ message: 'Enter the hours', targetId: 'contract-hours' }]);
		section.cancelForm();
		expect(section.formErrors).toEqual([]);
	});
});

describe('ContractSection for a contractor (#4389)', () => {
	const soldAs = `${path}/sold-as`;
	const contractor = { session: () => ({ ...session, roles: ['doula'], isContractor: true }) };
	const selling =
		(sold: { price: boolean; hour: boolean; overnight: boolean }): Answer =>
		(called) =>
			called === soldAs ? jsonResponse(sold) : undefined;

	it('asks what is sold, never the rates, and creates', async () => {
		const { section } = setup({
			engagement: { hasContract: false },
			screen: contractor,
			answer: selling({ price: true, hour: false, overnight: false })
		});

		await section.load();

		expect(asked()).toEqual([soldAs]);
		expect(section.canCreate).toBe(true);
		expect(section.isRateMissing).toBe(false);
		expect(section.error).toBe('');
	});

	it('asks for hours, and holds no rate, where care is sold by the hour', async () => {
		const { section } = setup({
			engagement: { hasContract: false, kind: 'postpartum' },
			screen: contractor,
			answer: selling({ price: false, hour: true, overnight: true })
		});

		await section.load();

		expect(section.termsOffer).toMatchObject({ soldBy: ['hour'], hasOvernight: true });
		expect(section.terms).toMatchObject({ price: '', hourlyRate: '', overnightRate: '' });
		expect(section.canCreate).toBe(true);
	});

	it('creates none, and offers the read again, where what is sold could not be read', async () => {
		const { section } = setup({
			engagement: { hasContract: false },
			screen: contractor,
			answer: (called) => (called === soldAs ? jsonResponse({ message: 'down' }, 500) : undefined)
		});

		await section.load();

		expect(section.isRatesUnread).toBe(true);
		expect(section.canCreate).toBe(false);
	});
});

describe('ContractSection, terms of one Client (#4284)', () => {
	const hourly = draftOf({ amountCents: 40_000, postpartumHours: { minutes: 600, hourlyCents: 4000, included: false } });

	it('saves the hours included with one birth', async () => {
		const { section } = await loaded({ stored: draftOf({ mergeFields: [], values: {}, postpartumHours: { minutes: 720, included: true } }) });
		expect(section.canChange).toBe(true);
		section.openForm();
		expect(section.terms.includedHours).toBe('12');
		section.changeTerms({ includedHours: '20' });

		await section.save(submit());

		expect(sent()).toContainEqual(['PUT', path, expect.objectContaining({ terms: { soldBy: 'price', minutes: 1200 } })]);
	});

	it('adds an overnight rate without changing how the care is sold', async () => {
		const { section } = await loaded({ stored: hourly, engagement: { kind: 'postpartum' } });
		section.openForm();
		expect(section.termsOffer).toMatchObject({ hasOvernight: false, canAddOvernight: true });

		section.changeTerms({ isOvernightAdded: true });
		expect(section.termsOffer).toMatchObject({ hasOvernight: true, canAddOvernight: false });
		section.changeTerms({ overnightHours: '2', overnightRate: '50' });
		await section.save(submit());

		expect(sent()).toContainEqual([
			'PUT',
			path,
			expect.objectContaining({ terms: { soldBy: 'hour', minutes: 600, overnightMinutes: 120, hourlyCents: 4000, overnightHourlyCents: 5000 } })
		]);
	});

	it('offers a Doula neither', async () => {
		const doula = { session: () => ({ ...session, roles: ['doula' as const], isContractor: false }) };
		const birth = await loaded({ screen: doula });
		expect(birth.section.termsOffer.hasIncluded).toBe(false);
		const postpartum = await loaded({ stored: hourly, engagement: { kind: 'postpartum' }, screen: doula });
		expect(postpartum.section.termsOffer.canAddOvernight).toBe(false);
	});

	it('reads the signed PDF of added hours', async () => {
		const { section } = await loaded({ answer: (called) => (called.endsWith('/pdf') ? new Response(new Blob(['PDF'])) : undefined) });

		await expect(section.fetchAddedHoursPdf('added-1')).resolves.toBeInstanceOf(Blob);

		expect(asked()).toEqual([`${path}/added-hours/added-1/pdf`]);
	});
});
