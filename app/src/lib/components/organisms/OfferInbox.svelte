<script lang="ts">
	/**
	 * A Staff member's own live Offers (#230, #317): the ones to answer, and
	 * the yeses not yet booked. The four decidable facts plus the terms are
	 * everything shown, because they are everything an Offer carries -- no
	 * Client name, no Engagement to click through to, until she accepts.
	 *
	 * onDecide owns the API call and the resulting state change; this
	 * component reports which Offer and which answer.
	 */
	import { tick } from 'svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import {
		answerByLine,
		clientFactRows,
		decideDescription,
		decisionOutcome,
		formatFee,
		getsWorkLabels,
		inboxBadge,
		isOpen,
		type DecideOffer,
		type DecisionOutcome,
		type Offer,
		type OfferAnswer
	} from '#lib/offer.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import DeclineOfferDialog from './DeclineOfferDialog.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';

	/*
	 * #2268: `outcome` says what an answer did. The card it answered is
	 * gone once the list reloads, so it is focused where it appears. It is
	 * bindable so a parent keeps it when the reload redraws this inbox. The
	 * Overview's Needs-you panel goes with its Offer, so that page says the
	 * outcome itself and binds nothing there (#3749).
	 */
	let {
		offers,
		onDecide,
		practiceName,
		timeZone,
		engagementHref,
		groupHeading,
		outcome = $bindable()
	}: {
		offers: Offer[];
		/**
		The Practice's zone, which reads when each Offer was sent.
		*/
		timeZone: string;
		onDecide: DecideOffer;
		practiceName: string;
		engagementHref: (engagementId: string) => string;
		outcome?: DecisionOutcome;
		/**
		Heads the list as one group of a page: drawn only with an Offer under it, and the page says when there are none.
		*/
		groupHeading?: string;
	} = $props();

	const headingId = $props.id();

	/*
	 * An Offer's facts, through `SummaryList` (#2021). `terms` is a
	 * Practice's own free text and may be a pasted URL (#595); the list's
	 * value column breaks it.
	 */
	function offerFacts(offer: Offer): SummaryListRow[] {
		const rows: SummaryListRow[] = isOpen(offer)
			? [{ label: 'Answer by', value: answerByLine(offer, timeZone) }]
			: [];
		rows.push(...clientFactRows(offer));
		if (offer.terms) {
			rows.push({ label: 'Terms', value: offer.terms });
		}
		if (isOpen(offer)) {
			rows.push({ label: 'Who gets it', value: getsWorkLabels[offer.getsWork] });
		} else if (offer.availableOn) {
			rows.push({ label: 'You said yes', value: formatCalendarDay(offer.availableOn) });
		}
		if (offer.familyDecidesBy) {
			rows.push({ label: 'Family decides by', value: formatCalendarDay(offer.familyDecidesBy) });
		}
		return rows;
	}

	let decidingId = $state('');
	let decideError = $state('');

	async function handleDecide(offerId: string, action: OfferAnswer, reason?: string): Promise<void> {
		decideError = '';
		outcome = undefined;
		decidingId = offerId;
		try {
			const wasAvailable = offers.find((offer) => offer.offerId === offerId)?.state === 'available';
			outcome = decisionOutcome(await onDecide(offerId, action, reason), practiceName, engagementHref, wasAvailable);
			declining = '';
			droppingOutId = '';
		} catch (error_) {
			decideError = error_ instanceof Error ? error_.message : "We couldn't answer this offer. Try again.";
		} finally {
			decidingId = '';
		}
	}

	// #2268: declining is final, so it is confirmed first, by the house's
	// hard confirm (docs/design/govuk-alignment.md, the modal Dialog).
	let declining = $state('');
	let isConfirmOpen = $state(false);

	// A yes taken back cannot be given again from here, so it asks first, in place.
	let droppingOutId = $state('');
	let keptId = $state('');

	function askToDecline(offerId: string) {
		declining = offerId;
		isConfirmOpen = true;
	}

	// Closed before the answer is sent, so the dialog's own return of
	// focus to Decline comes before the outcome takes it.
	// What was typed is kept until the answer has gone through.
	async function confirmDecline(reason: string | undefined) {
		isConfirmOpen = false;
		await tick();
		await handleDecide(declining, 'decline', reason);
	}
</script>

{#if outcome}
	<stack-l space="var(--space-2)">
		<Notice message={outcome.message} variant="status" isFocusedOnAppear />
		{#if outcome.link}
			<Link href={outcome.link.href} label={outcome.link.label} />
		{/if}
	</stack-l>
{/if}

{#snippet list()}
	<ul>
		{#each offers as offer (offer.offerId)}
			{@const badge = inboxBadge(offer)}
			<li>
				<div class="head">
					<span class="fee">{formatFee(offer.amountCents)}</span>
					<!-- Under "To answer", that an Offer awaits a decision is the heading again. -->
					{#if !(groupHeading && isOpen(offer))}<Badge {...badge} />{/if}
				</div>
				<SummaryList rows={offerFacts(offer)} isCompact />
				{#if isOpen(offer)}
					<!-- One group, Accept the one primary, so the two answers keep a
					     gap between them and wrap together at a narrow width (#2019). -->
					<cluster-l space="var(--space-3)">
						<Button
							label={offer.getsWork === 'family_pick' ? "I'm available" : 'Accept'}
							describedBy="offer-{offer.offerId}-decide-name"
							loading={decidingId === offer.offerId}
							onClick={() => handleDecide(offer.offerId, offer.getsWork === 'family_pick' ? 'available' : 'accept')}
						/>
						<Button
							label="Decline"
							variant="secondary"
							describedBy="offer-{offer.offerId}-decide-name"
							loading={decidingId === offer.offerId}
							onClick={() => askToDecline(offer.offerId)}
						/>
					</cluster-l>
					<span class="visually-hidden" id="offer-{offer.offerId}-decide-name"
						>{decideDescription(offer, timeZone)}</span
					>
				{:else if offer.state === 'available' && droppingOutId === offer.offerId}
					<InPlaceConfirm
						heading="Say you're no longer available?"
						confirmLabel="No longer available"
						onConfirm={() => handleDecide(offer.offerId, 'decline')}
						onCancel={() => {
							keptId = droppingOutId;
							droppingOutId = '';
						}}
					/>
				{:else if offer.state === 'available'}
					<Button
						label="No longer available"
						variant="secondary"
						describedBy="offer-{offer.offerId}-decide-name"
						focusOnAppearing={keptId === offer.offerId}
						onClick={() => (droppingOutId = offer.offerId)}
					/>
					<span class="visually-hidden" id="offer-{offer.offerId}-decide-name">{decideDescription(offer, timeZone)}</span>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

{#if offers.length === 0}
	{#if !groupHeading}
		<EmptyState message="You have no offers." />
	{/if}
{:else if groupHeading}
	<section aria-labelledby={headingId}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<stack-l space="var(--space-related)">
			<Heading level={2} variant="section" text={groupHeading} id={headingId} />
			{@render list()}
		</stack-l>
	</section>
{:else}
	{@render list()}
{/if}

{#if decideError}
	<Notice message={decideError} variant="error" />
{/if}

{#key declining}
	<DeclineOfferDialog bind:open={isConfirmOpen} {practiceName} keeps="decline-offer:{declining}" onConfirm={confirmDecline} />
{/key}

<style>
	@layer components {
		ul {
			display: grid;
			/* tokens:ignore -- the narrowest an Offer card is worth setting: its facts beside their keys */
			grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
			gap: var(--space-4);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		li {
			display: flex;
			flex-direction: column;
			gap: var(--space-4);
			align-items: flex-start;
			padding: var(--space-5);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		li > :global(dl) {
			align-self: stretch;
		}

		.head {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-3);
			align-items: center;
		}

		.fee {
			font-size: var(--text-subheading-size);
			font-weight: var(--font-weight-semibold);
		}
	}
</style>
