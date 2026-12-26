import { describe, expect, it } from 'vitest';
import type { Contract } from './contract.js';
import { addedCareStart, askedTerms, startingTerms, TERMS_FIELD_IDS, termsOffer, termsPriceCents, termsRows, type TermsDraft } from './contractTerms.js';
import type { RatesResponse } from './rates.js';

const card = (postpartumCents?: number, postpartumHours: RatesResponse['postpartumHours'] = {}): RatesResponse => ({
	rates: [
		{ kind: 'birth', amountCents: 250_000 },
		{ kind: 'postpartum', amountCents: postpartumCents }
	],
	postpartumHours
});

const contract = (overrides: Partial<Contract>): Contract => ({
	engagementId: 'engagement-1',
	status: 'draft',
	prose: '',
	mergeFields: [],
	values: {},
	hasSignedPdf: false,
	canRemind: false,
	...overrides
});

const flat = contract({ amountCents: 120_000 });
const hourly = contract({ amountCents: 108_000, postpartumHours: { minutes: 1440, hourlyCents: 4500, included: false } });
const twoRates = contract({
	amountCents: 152_000,
	postpartumHours: { minutes: 1440, overnightMinutes: 480, hourlyCents: 4500, overnightHourlyCents: 5500, included: false }
});
const included = contract({ amountCents: 250_000, postpartumHours: { minutes: 720, included: true } });

const blank: TermsDraft = { price: '', hours: '', overnightHours: '', hourlyRate: '', overnightRate: '' };

const refused = (draft: Partial<TermsDraft>, offer: Parameters<typeof askedTerms>[1]) =>
	(askedTerms({ ...blank, soldBy: 'hour', ...draft }, offer, true) as { targetId: string }[]).map((error) => error.targetId);

describe('termsOffer', () => {
	it.each([
		['a birth has nothing to ask', 'birth', included, card(180_000, { hourlyCents: 4500 }), [], false],
		['postpartum at one price', 'postpartum', undefined, card(180_000), ['price'], false],
		['postpartum by the hour', 'postpartum', undefined, card(undefined, { hourlyCents: 4500 }), ['hour'], false],
		['postpartum both ways', 'postpartum', undefined, card(180_000, { hourlyCents: 4500, overnightHourlyCents: 5500 }), ['price', 'hour'], true],
		['nothing read yet', 'postpartum', undefined, undefined, [], false],
		['a Draft at one price, whose rate has gone', 'postpartum', flat, card(undefined, { hourlyCents: 4500 }), ['price', 'hour'], false],
		['a Draft agreed at one hourly rate, before an overnight one was set', 'postpartum', hourly, card(180_000, { hourlyCents: 4500, overnightHourlyCents: 5500 }), ['price', 'hour'], false],
		['a Draft by the hour with the rates not read', 'postpartum', twoRates, undefined, ['hour'], true],
		['a Draft by the hour whose care became a birth', 'birth', hourly, card(), ['price', 'hour'], false]
	] as const)('%s', (_name, kind, held, rates, soldBy, hasOvernight) => {
		expect(termsOffer(kind, held, rates)).toMatchObject({ soldBy, hasOvernight });
	});

	it.each([
		['a birth with a Draft', 'birth', included, { hasIncluded: true, canAddOvernight: false }],
		['a birth with none', 'birth', undefined, { hasIncluded: false, canAddOvernight: false }],
		['a Draft at one hourly rate', 'postpartum', hourly, { hasIncluded: false, canAddOvernight: true }],
		['a Draft at two', 'postpartum', twoRates, { hasIncluded: false, canAddOvernight: false }]
	] as const)('%s', (_name, kind, held, offered) => {
		expect(termsOffer(kind, held, card())).toMatchObject(offered);
	});
});

describe('startingTerms', () => {
	const both = card(180_000, { hourlyCents: 4000, overnightHourlyCents: 5000 });

	it('asks how the care is sold only where there are two ways and no Draft', () => {
		expect(startingTerms({ soldBy: ['price', 'hour'], hasOvernight: true }, 'postpartum', undefined, both)).toEqual({
			...blank,
			soldBy: undefined,
			price: '1800.00',
			hourlyRate: '40.00',
			overnightRate: '50.00',
			includedHours: ''
		});
		expect(startingTerms({ soldBy: ['hour'], hasOvernight: false }, 'postpartum', undefined, undefined).soldBy).toBe('hour');
	});

	it('opens on what the Draft holds, not on the rate card', () => {
		const offer = { soldBy: ['price', 'hour'], hasOvernight: true } as const;

		expect(startingTerms(offer, 'postpartum', twoRates, both)).toEqual({
			soldBy: 'hour',
			price: '1800.00',
			hours: '24',
			overnightHours: '8',
			hourlyRate: '45.00',
			overnightRate: '55.00',
			includedHours: ''
		});
		expect(startingTerms(offer, 'postpartum', hourly, both).overnightRate).toBe('50.00');
		expect(startingTerms({ ...offer, soldBy: [] }, 'birth', included, both).includedHours).toBe('12');
		expect(startingTerms(offer, 'postpartum', flat, both)).toMatchObject({ soldBy: 'price', price: '1200.00', hourlyRate: '40.00' });
	});
});

describe('termsPriceCents', () => {
	const one = { soldBy: ['hour'], hasOvernight: false } as const;
	const two = { soldBy: ['hour'], hasOvernight: true } as const;

	it.each([
		['hours at one rate', { hours: '24', hourlyRate: '45' }, one, 108_000],
		['a half cent rounds up', { hours: '0.5', hourlyRate: '45.01' }, one, 2251],
		['each rate rounds by itself', { hours: '0.25', hourlyRate: '45.02', overnightHours: '0.25', overnightRate: '55.02' }, two, 1126 + 1376],
		['overnight hours alone', { hours: '', hourlyRate: '45', overnightHours: '8', overnightRate: '55' }, two, 44_000],
		['no hours yet', { hourlyRate: '45' }, one, undefined],
		['no rate', { hours: '24' }, one, undefined]
	])('%s', (_name, typed, offer, cents) => {
		expect(termsPriceCents({ ...blank, ...typed }, offer)).toBe(cents);
	});
});

describe('askedTerms', () => {
	const both = { soldBy: ['price', 'hour'], hasOvernight: false } as const;
	const overnight = { soldBy: ['price', 'hour'], hasOvernight: true } as const;

	it('asks for an answer before anything else', () => {
		expect(askedTerms(blank, both, true)).toEqual([{ message: 'Select how this care is sold', targetId: TERMS_FIELD_IDS.soldBy }]);
	});

	it('sends a price only from someone who sets one', () => {
		const draft = { ...blank, soldBy: 'price', price: '1200' } as const;

		expect(askedTerms(draft, both, true)).toEqual({ soldBy: 'price', amountCents: 120_000 });
		expect(askedTerms({ ...draft, price: '' }, both, false)).toEqual({ soldBy: 'price' });
		expect(askedTerms({ ...draft, price: '0' }, both, true)).toEqual([
			{ message: 'Enter a price greater than $0', targetId: TERMS_FIELD_IDS.amountCents }
		]);
	});

	it('sends hours from anyone and rates only from someone who sets them', () => {
		const draft = { soldBy: 'hour', price: '', hours: '24', overnightHours: '8.25', hourlyRate: '45', overnightRate: '55' } as const;

		expect(askedTerms(draft, overnight, true)).toEqual({
			soldBy: 'hour',
			minutes: 1440,
			overnightMinutes: 495,
			hourlyCents: 4500,
			overnightHourlyCents: 5500
		});
		expect(askedTerms(draft, both, true)).toEqual({ soldBy: 'hour', minutes: 1440, hourlyCents: 4500 });
		expect(askedTerms({ ...draft, hourlyRate: '', overnightRate: '' }, overnight, false)).toEqual({
			soldBy: 'hour',
			minutes: 1440,
			overnightMinutes: 495
		});
	});

	it.each([
		['12.5', { soldBy: 'price', minutes: 750 }],
		['', { soldBy: 'price', minutes: 0 }],
		[undefined, { soldBy: 'price', minutes: 0 }],
		['0', { soldBy: 'price', minutes: 0 }],
		['1.1', [{ message: 'Enter the hours, to the nearest quarter of an hour', targetId: TERMS_FIELD_IDS.includedHours }]]
	])('sends %j hours included with one birth', (includedHours, sent) => {
		expect(askedTerms({ ...blank, includedHours }, { soldBy: [], hasOvernight: false, hasIncluded: true }, true)).toEqual(sent);
	});

	it.each([
		['', '8'],
		['24', '']
	])('takes daytime hours %j with overnight hours %j', (hours, overnightHours) => {
		expect(askedTerms({ ...blank, soldBy: 'hour', hours, overnightHours }, overnight, false)).not.toBeInstanceOf(Array);
	});

	it('names every field it refuses', () => {
		expect(refused({}, both)).toEqual([TERMS_FIELD_IDS.minutes, TERMS_FIELD_IDS.hourlyCents]);
		expect(refused({ hours: '1.1', overnightHours: '-1', hourlyRate: '0.5' }, overnight)).toEqual([
			TERMS_FIELD_IDS.minutes,
			TERMS_FIELD_IDS.hourlyCents,
			TERMS_FIELD_IDS.overnightMinutes,
			TERMS_FIELD_IDS.overnightHourlyCents
		]);
	});
});

describe('termsRows (#4759)', () => {
	const typed: TermsDraft = { ...blank, soldBy: 'hour', hours: '24', hourlyRate: '45', overnightHours: '40', overnightRate: '55' };

	it.each<[string, TermsDraft, boolean, boolean, { label: string; value: string }[]]>([
		['one rate', typed, false, true, [{ label: 'Hours', value: '24 hours at $45.00 an hour' }]],
		[
			'two rates',
			typed,
			true,
			true,
			[
				{ label: 'Daytime', value: '24 hours at $45.00 an hour' },
				{ label: 'Overnight', value: '40 hours at $55.00 an hour' }
			]
		],
		['no money for a contractor', typed, false, false, [{ label: 'Hours', value: '24 hours' }]],
		['no hours', { ...typed, hours: '' }, false, true, [{ label: 'Hours', value: 'None yet' }]],
		['one price', { ...blank, soldBy: 'price', price: '1800' }, false, true, [{ label: 'Price', value: '$1,800.00' }]],
		['no price', { ...blank, soldBy: 'price' }, false, true, [{ label: 'Price', value: 'None yet' }]],
		['one price for a contractor', { ...blank, soldBy: 'price', price: '1800' }, false, false, []]
	])('says %s', (_name, draft, hasOvernight, canReadMoney, rows) => {
		expect(termsRows(draft, { soldBy: ['hour'], hasOvernight }, canReadMoney)).toEqual(rows);
	});
});

describe('addedCareStart (ADR-0090)', () => {
	it('offers one price always, and the hour where the Practice sells by it', () => {
		expect(addedCareStart().offer).toEqual({ soldBy: ['price'], hasOvernight: false, isAdded: true });
		const { offer, draft } = addedCareStart(card(180_000, { hourlyCents: 4500, overnightHourlyCents: 5500 }));
		expect(offer).toEqual({ soldBy: ['price', 'hour'], hasOvernight: true, isAdded: true });
		expect(draft).toMatchObject({ soldBy: undefined, price: '1800.00', hourlyRate: '45.00', overnightRate: '55.00', description: '' });
	});

	it('asks what is added at one price, and sends it', () => {
		const { offer, draft } = addedCareStart(card(180_000));
		expect(draft.soldBy).toBe('price');
		expect(askedTerms(draft, offer, true)).toEqual([{ message: "Enter what you're adding", targetId: TERMS_FIELD_IDS.description }]);
		expect(askedTerms({ ...draft, description: ' 5 more visits ' }, offer, true)).toEqual({ soldBy: 'price', description: '5 more visits', amountCents: 180_000 });
	});
});
