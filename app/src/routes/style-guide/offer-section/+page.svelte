<script lang="ts" module>
	export const hasModal = true;
</script>

<script lang="ts">
	import OfferSection from '#lib/components/organisms/OfferSection.svelte';
	import { bookedOffers, familyOffers, lostPick, offerActs, openOffer } from '../offerDemo.js';
	import type { Offer } from '#lib/offer.js';

	/*
	 * The longest realistic value, not a representative one (ADR-0025): an
	 * Offer names a place and states its terms in the Practice's own words,
	 * and every Doula in the picker is named in full.
	 */
	const offers: Offer[] = [
		openOffer,
		{
			offerId: 'of_2',
			state: 'declined',
			clientFirstInitial: 'S',
			clientArea: 'Irondequoit and the north-east suburbs of Rochester, NY',
			dueDate: '2027-11-02',
			employmentType: 'employee',
			offeredAt: '2026-07-20T00:00:00Z',
			expiresAt: '2026-07-27T00:00:00Z',
			getsWork: 'first_yes',
			isFamilyPick: false,
			isShown: false,
			decidedAt: '2026-07-21T00:00:00Z',
			targetName: 'Renata Chiamaka Okonkwo-Adeyemi',
			targetStaffId: 'st_2',
			declineReason:
				'I am already on call for two births that month, and the second is a planned home birth an hour south of the city. Details are at https://example.org/calendars/november-2027/on-call-and-backup-arrangements-for-the-whole-team'
		}
	];

	const doulas = [
		{
			staffId: 'st_1',
			name: 'Persephone Adeyemi-Wollstonecraft',
			employmentType: 'contractor'
		},
		{ staffId: 'st_2', name: 'Renata Chiamaka Okonkwo-Adeyemi', employmentType: 'employee' }
	];

	const familyPick = { familyDecidesBy: '2026-08-20', dayPassed: false, canSetNewDay: false };
</script>

<stack-l space="var(--space-6)">
	<h1>Offer section</h1>

	<!--
		#2004: the Offers are read first and the form opens only when asked,
		so both are drawn here as states of their own -- the sweep never
		presses the opener (ADR-0025).
	-->
	<section>
		<h2>Offers already made, read first</h2>
		<OfferSection timeZone="America/New_York" {offers} {doulas} {...offerActs} />
	</section>

	<section>
		<h2>Offers already made, and the form for another, opened</h2>
		<OfferSection timeZone="America/New_York"
			{offers}
			{doulas}
			clientName="Anne-Marie Ochieng-Whitfield"
			isFormOpen
			{...offerActs}
		/>
	</section>

	<section>
		<h2>The family picks: a pick, and Doulas to book</h2>
		<OfferSection timeZone="America/New_York" offers={[...familyOffers]} getsWork="family_pick" {familyPick} {doulas} {...offerActs} />
	</section>

	<section>
		<h2>The family's pick is no longer available</h2>
		<OfferSection timeZone="America/New_York" offers={lostPick} getsWork="family_pick" {familyPick} {doulas} {...offerActs} />
	</section>

	<section>
		<h2>The family's day passed with nobody booked</h2>
		<OfferSection
			timeZone="America/New_York"
			offers={familyOffers.map((offer) => ({ ...offer, state: 'expired', isShown: false }))}
			familyPick={{ ...familyPick, dayPassed: true, canSetNewDay: true }}
			{doulas}
			{...offerActs}
		/>
	</section>

	<section>
		<h2>The family's pick is booked</h2>
		<OfferSection timeZone="America/New_York" offers={bookedOffers} {doulas} {...offerActs} />
	</section>

	<section>
		<h2>The form for another, with who gets the work already answered</h2>
		<OfferSection timeZone="America/New_York" offers={[...familyOffers]} getsWork="family_pick" {familyPick} {doulas} isFormOpen {...offerActs} />
	</section>

	<section>
		<h2>Nobody asked yet</h2>
		<OfferSection timeZone="America/New_York" offers={[]} {doulas} {...offerActs} />
	</section>

	<!--
		#1432: the two states with nobody to pick, drawn here so the
		continuum sweep (ADR-0025) measures each at 320px. The first is a
		Practice with no Doula other than the reader; the second is a
		roster read that failed, which is not said in the same words.
	-->
	<section>
		<h2>No one at the Practice to pick</h2>
		<OfferSection timeZone="America/New_York" offers={[]} doulas={[]} isFormOpen {...offerActs} />
	</section>

	<section>
		<h2>The roster couldn't be read</h2>
		<OfferSection timeZone="America/New_York" offers={[]} doulas={undefined} isFormOpen {...offerActs} />
	</section>
</stack-l>
