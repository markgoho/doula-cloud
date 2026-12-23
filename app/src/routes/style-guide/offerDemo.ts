import type { Offer } from '#lib/offer.js';

/*
 * The longest realistic value, not a representative one (ADR-0025): an
 * Offer names a place and states its terms in the Practice's own words,
 * and the amount is a four-figure birth package.
 */
export const openOffer: Offer = {
	offerId: 'of_1',
	state: 'offered',
	clientFirstInitial: 'S',
	clientArea: 'Irondequoit and the north-east suburbs of Rochester, NY',
	dueDate: '2027-11-02',
	amountCents: 425_000,
	terms:
		'Two prenatal visits at the Client\'s home, continuous support through the birth wherever it happens, and one postpartum visit in the first fortnight.',
	employmentType: 'contractor',
	offeredAt: '2026-08-01T00:00:00Z',
	expiresAt: '2026-08-08T00:00:00Z',
	getsWork: 'first_yes',
	isFamilyPick: false,
	isShown: false
};

const available: Offer = {
	...openOffer,
	offerId: 'of_a',
	state: 'available',
	targetName: 'Persephone Adeyemi-Wollstonecraft',
	targetStaffId: 'st_1',
	getsWork: 'family_pick',
	familyDecidesBy: '2026-08-20',
	expiresAt: '2026-08-21T04:00:00Z',
	availableOn: '2026-08-03'
};

/**
Work the family picks a Doula for: a pick, a Doula they have not met, one still to answer.
*/
export const familyOffers: readonly [Offer, ...Offer[]] = [
	{ ...available, familyMetOn: '2026-08-10', isShown: true, isFamilyPick: true },
	{ ...available, offerId: 'of_b', targetName: 'Renata Chiamaka Okonkwo-Adeyemi', targetStaffId: 'st_2' },
	{ ...available, offerId: 'of_c', state: 'offered', availableOn: undefined, targetName: 'Lena Vasquez', targetStaffId: 'st_3' }
];

const settled = '2026-08-12T15:00:00Z';

export const lostPick: Offer[] = familyOffers.map((offer) =>
	offer.isFamilyPick ? { ...offer, state: 'declined', isShown: false, decidedAt: settled } : offer
);

export const bookedOffers: Offer[] = familyOffers.map((offer) => ({
	...offer,
	state: offer.isFamilyPick ? 'accepted' : 'superseded',
	isShown: false,
	decidedAt: settled
}));

const done = async () => {};

export const offerActs = { onCreate: done, onWithdraw: done, onBook: done, onShow: done, onFamilyMet: done, onNewDay: done };
