/**
 * How the care on a Draft Contract is sold (#4282): at one price, or by the
 * hour. What a form asks, what it opens holding, and what it sends. The BFF
 * prices the hours; the price here is what the form shows before the save.
 */
import type { ContractSoldAs } from './bff.generated.js';
import type { Contract } from './contract.js';
import type { FormError } from './formErrors.js';
import {
	hourlyToCents,
	hoursPriceCents,
	hoursToMinutes,
	hoursWords,
	minutesToHours,
	type EngagementKind,
	type RatesResponse
} from './rates.js';
import { formatAmount } from './invoice.js';
import { centsToDollars, dollarsToCents } from './money.js';

export type SoldBy = 'price' | 'hour';

export interface ContractTerms {
	soldBy: SoldBy;
	description?: string;
	amountCents?: number;
	minutes?: number;
	overnightMinutes?: number;
	hourlyCents?: number;
	overnightHourlyCents?: number;
}

/**
What the form holds, as typed.
*/
export interface TermsDraft {
	soldBy?: SoldBy;
	price: string;
	hours: string;
	overnightHours: string;
	hourlyRate: string;
	overnightRate: string;
	/**
	An overnight rate asked for on a Draft that was agreed at one rate.
	*/
	isOvernightAdded?: boolean;
	/**
	The hours included with this Client's birth.
	*/
	includedHours?: string;
	/**
	What care added to a signed Contract at one price is.
	*/
	description?: string;
}

/**
What the form can ask. No way to sell it means the care has no terms to ask for.
*/
export interface TermsOffer {
	soldBy: readonly SoldBy[];
	hasOvernight: boolean;
	/**
	A Draft agreed at one hourly rate, which an overnight rate can join.
	*/
	canAddOvernight?: boolean;
	/**
	A birth's Draft, whose included hours can be this Client's own.
	*/
	hasIncluded?: boolean;
	/**
	Care added to a signed Contract, which says what it is where it has one price.
	*/
	isAdded?: boolean;
}

export const hasTermsToAsk = ({ soldBy, hasIncluded }: TermsOffer) => soldBy.length > 0 || hasIncluded === true;

export const SOLD_BY_NAME = 'contract-sold-by';

export const TERMS_FIELD_IDS = {
	soldBy: `${SOLD_BY_NAME}-price`,
	description: 'contract-description',
	amountCents: 'contract-price',
	minutes: 'contract-hours',
	hourlyCents: 'contract-hourly-rate',
	overnightMinutes: 'contract-overnight-hours',
	overnightHourlyCents: 'contract-overnight-rate',
	includedHours: 'contract-included-hours'
} as const;

const NOTHING_YET = 'None yet';

const isByTheHour = (contract: Contract | undefined) => contract?.postpartumHours !== undefined && !contract.postpartumHours.included;

const flatCents = (card: RatesResponse | undefined, kind: EngagementKind) => card?.rates.find((rate) => rate.kind === kind)?.amountCents;

/**
Which ways the Practice sells this care: read off the rate card, or as the BFF
answers a reader who may not read it.
*/
export function soldOf(kind: EngagementKind, source: RatesResponse | ContractSoldAs | undefined): ContractSoldAs {
	if (source && !('rates' in source)) return source;
	return {
		price: flatCents(source, kind) !== undefined,
		hour: source?.postpartumHours.hourlyCents !== undefined,
		overnight: source?.postpartumHours.overnightHourlyCents !== undefined
	};
}

export function termsOffer(kind: EngagementKind, contract: Contract | undefined, source: RatesResponse | ContractSoldAs | undefined): TermsOffer {
	const sold = soldOf(kind, source);
	const isHeldByTheHour = isByTheHour(contract);
	if (kind !== 'postpartum' && !isHeldByTheHour) {
		return { soldBy: [], hasOvernight: false, canAddOvernight: false, hasIncluded: contract?.status === 'draft' };
	}
	const isAtOnePrice = (contract !== undefined && !isHeldByTheHour) || sold.price;
	const isSoldByTheHour = isHeldByTheHour || sold.hour;
	const isHeldOvernight = contract?.postpartumHours?.overnightMinutes !== undefined;
	return {
		soldBy: [...(isAtOnePrice ? (['price'] as const) : []), ...(isSoldByTheHour ? (['hour'] as const) : [])],
		hasOvernight: isHeldByTheHour ? isHeldOvernight : sold.overnight,
		canAddOvernight: isHeldByTheHour && !isHeldOvernight,
		hasIncluded: false
	};
}

/**
What can be added to a signed Contract that is not sold by the hour, and what
the form opens holding (ADR-0090). One price is always offered: a package can
be made up for this Client.
*/
export function addedCareStart(card?: RatesResponse): { offer: TermsOffer; draft: TermsDraft } {
	const { hour, overnight } = soldOf('postpartum', card);
	const offer: TermsOffer = { soldBy: hour ? ['price', 'hour'] : ['price'], hasOvernight: overnight, isAdded: true };
	return { offer, draft: { ...startingTerms(offer, 'postpartum', undefined, card), description: '' } };
}

const dollarsOf = (cents: number | undefined) => (cents === undefined ? '' : centsToDollars(cents));
const hoursOf = (minutes: number | undefined) => (minutes === undefined ? '' : minutesToHours(minutes));

/**
What the form opens holding: the Draft's own terms, then the rate card's.
*/
export function startingTerms(
	offer: TermsOffer,
	kind: EngagementKind,
	contract: Contract | undefined,
	card: RatesResponse | undefined
): TermsDraft {
	const held = isByTheHour(contract) ? contract?.postpartumHours : undefined;
	const rates = held ?? card?.postpartumHours;
	let soldBy: SoldBy | undefined;
	if (held) soldBy = 'hour';
	else if (contract) soldBy = 'price';
	else if (offer.soldBy.length === 1) soldBy = offer.soldBy[0];
	return {
		soldBy,
		price: dollarsOf(held ? flatCents(card, kind) : (contract?.amountCents ?? flatCents(card, kind))),
		hours: hoursOf(held?.minutes),
		overnightHours: hoursOf(held?.overnightMinutes),
		hourlyRate: dollarsOf(rates?.hourlyCents),
		overnightRate: dollarsOf(rates?.overnightHourlyCents ?? card?.postpartumHours.overnightHourlyCents),
		includedHours: hoursOf(contract?.postpartumHours?.included ? contract.postpartumHours.minutes : undefined)
	};
}

/**
The price the form shows for its hours, or undefined until there is one to show.
*/
export function termsPriceCents(draft: TermsDraft, { hasOvernight }: TermsOffer): number | undefined {
	const parts = [
		{ minutes: hoursToMinutes(draft.hours), cents: hourlyToCents(draft.hourlyRate) },
		...(hasOvernight ? [{ minutes: hoursToMinutes(draft.overnightHours), cents: hourlyToCents(draft.overnightRate) }] : [])
	].filter((part) => part.minutes !== undefined);
	if (parts.length === 0 || parts.some((part) => part.cents === undefined)) return undefined;
	let total = 0;
	for (const { minutes, cents } of parts) total += hoursPriceCents(minutes!, cents!);
	return total;
}

/**
The terms as facts, for a form that is not asking for them.
*/
export function termsRows(draft: TermsDraft, { hasOvernight }: TermsOffer, canReadMoney: boolean): { label: string; value: string }[] {
	if (draft.soldBy === 'price') {
		const cents = dollarsToCents(draft.price);
		return canReadMoney ? [{ label: 'Price', value: cents === undefined ? NOTHING_YET : formatAmount(cents) }] : [];
	}
	const rowOf = (label: string, hours: string, rate: string) => {
		const minutes = hoursToMinutes(hours);
		const cents = canReadMoney ? hourlyToCents(rate) : undefined;
		const price = cents === undefined ? '' : ` at ${formatAmount(cents)} an hour`;
		return { label, value: minutes === undefined ? NOTHING_YET : `${hoursWords(minutes)}${price}` };
	};
	return [
		rowOf(hasOvernight ? 'Daytime' : 'Hours', draft.hours, draft.hourlyRate),
		...(hasOvernight ? [rowOf('Overnight', draft.overnightHours, draft.overnightRate)] : [])
	];
}

const isNone = (hours: string) => Number(hours) === 0;

/**
What to send, or why the form cannot be sent. Only an Owner or an Admin sends a rate or a price.
*/
export function askedTerms(draft: TermsDraft, offer: TermsOffer, canPrice: boolean): ContractTerms | FormError[] {
	if (offer.hasIncluded) {
		const minutes = isNone(draft.includedHours ?? '') ? 0 : hoursToMinutes(draft.includedHours!);
		return minutes === undefined
			? [{ message: 'Enter the hours, to the nearest quarter of an hour', targetId: TERMS_FIELD_IDS.includedHours }]
			: { soldBy: 'price', minutes };
	}
	if (draft.soldBy === undefined) return [{ message: 'Select how this care is sold', targetId: TERMS_FIELD_IDS.soldBy }];
	const errors: FormError[] = [];
	const refuse = (isRefused: boolean, field: keyof typeof TERMS_FIELD_IDS, message: string) => {
		if (isRefused) errors.push({ message, targetId: TERMS_FIELD_IDS[field] });
	};

	if (draft.soldBy === 'price') {
		const amountCents = canPrice ? dollarsToCents(draft.price) : undefined;
		const description = offer.isAdded ? draft.description?.trim() : undefined;
		refuse(offer.isAdded === true && !description, 'description', "Enter what you're adding");
		refuse(canPrice && amountCents === undefined, 'amountCents', 'Enter a price greater than $0');
		return errors.length > 0 ? errors : { soldBy: 'price', description, amountCents };
	}

	const { hasOvernight } = offer;
	const minutes = hoursToMinutes(draft.hours);
	const overnightMinutes = hasOvernight ? hoursToMinutes(draft.overnightHours) : undefined;
	const hourlyCents = canPrice ? hourlyToCents(draft.hourlyRate) : undefined;
	const overnightHourlyCents = canPrice && hasOvernight ? hourlyToCents(draft.overnightRate) : undefined;
	const mayBeNone = hasOvernight && isNone(draft.hours) && !isNone(draft.overnightHours);
	refuse(minutes === undefined && !mayBeNone, 'minutes', `Enter the ${hasOvernight ? 'daytime ' : ''}hours, to the nearest quarter of an hour`);
	refuse(canPrice && hourlyCents === undefined, 'hourlyCents', hasOvernight ? 'Enter a daytime rate of $1 or more' : 'Enter an hourly rate of $1 or more');
	refuse(
		hasOvernight && overnightMinutes === undefined && !isNone(draft.overnightHours),
		'overnightMinutes',
		'Enter the overnight hours, to the nearest quarter of an hour'
	);
	refuse(canPrice && hasOvernight && overnightHourlyCents === undefined, 'overnightHourlyCents', 'Enter an overnight rate of $1 or more');
	return errors.length > 0 ? errors : { soldBy: 'hour', minutes, overnightMinutes, hourlyCents, overnightHourlyCents };
}
