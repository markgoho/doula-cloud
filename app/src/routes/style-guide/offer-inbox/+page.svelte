<script lang="ts" module>
	export const hasModal = true;
</script>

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
		{ ...openOffer, offerId: 'of_2', amountCents: undefined, employmentType: 'employee', terms: undefined }
	];

	const familyInbox: Offer[] = [
		{ ...openOffer, offerId: 'of_5', getsWork: 'family_pick', familyDecidesBy: '2026-08-06' },
		{ ...familyOffers[0], offerId: 'of_6' }
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Offer inbox</h1>

	<section>
		<h2>Two to answer</h2>
		<OfferInbox timeZone="America/New_York" {offers} onDecide={decide} practiceName="Rooted Birth Collective" engagementHref={() => '#'} />
	</section>

	<section>
		<h2>The family picks: asked, and available</h2>
		<OfferInbox timeZone="America/New_York" offers={familyInbox} onDecide={decide} practiceName="Rooted Birth Collective" engagementHref={() => '#'} />
	</section>

	<section>
		<h2>Nothing offered</h2>
		<OfferInbox timeZone="America/New_York" offers={[]} onDecide={decide} practiceName="Rooted Birth Collective" engagementHref={() => '#'} />
	</section>
</stack-l>
