<script lang="ts">
	import OfferInbox from '#lib/components/organisms/OfferInbox.svelte';
	import { familyOffers, openOffer } from '../offerDemo.js';
	import type { Offer, OfferAnswer, OfferDecision } from '#lib/offer.js';

	const decide = async (offerId: string, action: OfferAnswer): Promise<OfferDecision> => ({
		offerId,
		state: ({ accept: 'accepted', available: 'available', decline: 'declined' } as const)[action]
	});

	/*
	 * The longest realistic value, not a representative one (ADR-0025): an
	 * Offer names a place and states its terms in the Practice's own words,
	 * and the amount is a four-figure birth package.
	 */
	const offers: Offer[] = [
		openOffer,
		{
			offerId: 'of_2',
			state: 'accepted',
			clientFirstInitial: '',
			clientArea: '',
			dueDate: '',
			employmentType: 'contractor',
			offeredAt: '2026-06-01T00:00:00Z',
			expiresAt: '2026-06-08T00:00:00Z',
			getsWork: 'first_yes',
			isFamilyPick: false,
			isShown: false,
			decidedAt: '2026-06-02T00:00:00Z',
			acceptedOn: '2026-06-02'
		},
		{
			offerId: 'of_3',
			state: 'accepted',
			clientFirstInitial: '',
			clientArea: '',
			dueDate: '',
			dueMonth: '2026-11',
			amountCents: 425_000,
			employmentType: 'contractor',
			offeredAt: '2026-04-01T00:00:00Z',
			expiresAt: '2026-04-08T00:00:00Z',
			getsWork: 'first_yes',
			isFamilyPick: false,
			isShown: false,
			decidedAt: '2026-04-02T00:00:00Z',
			acceptedOn: '2026-04-02',
			feePaid: { amountCents: 425_000, method: 'bank_transfer', paidOn: '2026-09-30' },
			endedOn: '2026-10-31'
		},
		{
			offerId: 'of_4',
			state: 'accepted',
			clientFirstInitial: '',
			clientArea: '',
			dueDate: '',
			dueMonth: '2027-02',
			amountCents: 45_000,
			employmentType: 'contractor',
			offeredAt: '2026-05-01T00:00:00Z',
			expiresAt: '2026-05-08T00:00:00Z',
			getsWork: 'first_yes',
			isFamilyPick: false,
			isShown: false,
			decidedAt: '2026-05-02T00:00:00Z',
			acceptedOn: '2026-05-02',
			engagementId: 'eng_4'
		}
	];

	const familyInbox: Offer[] = [
		{ ...openOffer, offerId: 'of_5', getsWork: 'family_pick', familyDecidesBy: '2026-08-06' },
		{ ...familyOffers[0], offerId: 'of_6' },
		{ ...familyOffers[0], offerId: 'of_7', state: 'superseded', decidedAt: '2026-08-05T15:00:00Z', clientFirstInitial: '', clientArea: '', dueDate: '' }
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Offer inbox</h1>

	<section>
		<h2>One still open, one already decided</h2>
		<OfferInbox timeZone="America/New_York" {offers} onDecide={decide} practiceName="Rooted Birth Collective" engagementHref={() => '#'} />
	</section>

	<section>
		<h2>The family picks: asked, available, and another Doula booked</h2>
		<OfferInbox timeZone="America/New_York" offers={familyInbox} onDecide={decide} practiceName="Rooted Birth Collective" engagementHref={() => '#'} />
	</section>

	<section>
		<h2>Nothing offered</h2>
		<OfferInbox timeZone="America/New_York" offers={[]} onDecide={decide} practiceName="Rooted Birth Collective" engagementHref={() => '#'} />
	</section>
</stack-l>
