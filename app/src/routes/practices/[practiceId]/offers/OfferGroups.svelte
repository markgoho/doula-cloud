<script lang="ts">
	/*
	 * A Doula's Offers in three groups by what each needs (#4359): To answer,
	 * Your work, Closed. A group is its own read, and one with nothing in it
	 * is not drawn.
	 */
	import { dayIn } from '#lib/zonedTime.js';
	import { formatCalendarDay, formatCalendarMonth, formatInstant } from '#lib/dates.js';
	import { feePaidLine } from '#lib/doulaFee.js';
	import {
		engagementLinkLabel,
		formatFee,
		inboxBadge,
		type DecideOffer,
		type DecisionOutcome,
		type Offer
	} from '#lib/offer.js';
	import type { PaginatedList } from '#lib/paginatedList.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import OfferInbox from '#lib/components/organisms/OfferInbox.svelte';

	let {
		toAnswer,
		work,
		closed,
		onDecide,
		practiceName,
		timeZone,
		engagementHref,
		outcome = $bindable()
	}: {
		toAnswer: PaginatedList<Offer>;
		work: PaginatedList<Offer>;
		closed: PaginatedList<Offer>;
		onDecide: DecideOffer;
		practiceName: string;
		timeZone: string;
		engagementHref: (engagementId: string) => string;
		outcome?: DecisionOutcome;
	} = $props();

	const CLOSED_SHOWN = 3;
	let isAllClosedShown = $state(false);

	const uid = $props.id();
	const workId = `${uid}-work`;
	const closedId = `${uid}-closed`;
	const toAnswerMoreId = `${uid}-to-answer`;

	const isEmpty = $derived(!outcome && [toAnswer, work, closed].every((list) => list.items.length === 0));
	const closedRows = $derived(isAllClosedShown ? closed.items : closed.items.slice(0, CLOSED_SHOWN));

	const dueWords = (offer: Offer) => (offer.dueMonth ? `Due ${formatCalendarMonth(offer.dueMonth)}` : '');

	// The Client is named only while the work is the reader's; the BFF decides.
	function workName(offer: Offer): string {
		if (offer.clientName) return offer.clientName;
		if (offer.dueMonth) return dueWords(offer);
		return offer.acceptedOn ? `Accepted ${formatCalendarDay(offer.acceptedOn)}` : 'Accepted';
	}

	// #2271: what the Practice recorded paying, and only that. Only a fee is ever paid.
	function paidStatus(offer: Offer): string {
		if (offer.amountCents === undefined) return '';
		return offer.feePaid ? `Paid ${formatCalendarDay(offer.feePaid.paidOn)}` : 'Payment not recorded yet';
	}

	function workFacts(offer: Offer): SummaryListRow[] {
		const rows: SummaryListRow[] = [];
		if (offer.acceptedOn) {
			const label = offer.getsWork === 'family_pick' ? 'Booked on' : 'Accepted on';
			rows.push({ label, value: formatCalendarDay(offer.acceptedOn) });
		}
		if (offer.feePaid) rows.push({ label: 'Paid', value: feePaidLine(offer.feePaid, formatCalendarDay(offer.feePaid.paidOn)) });
		if (offer.terms) rows.push({ label: 'Terms', value: offer.terms });
		return rows;
	}

	function closedOn(offer: Offer): string {
		return offer.decidedAt ? formatCalendarDay(dayIn(new Date(offer.decidedAt), timeZone)) : '';
	}
</script>

{#snippet more(list: PaginatedList<Offer>, headingId: string)}
	{#if list.hasMore}
		<Button label="Load more" variant="secondary" describedBy={headingId} loading={list.isLoadingMore} onClick={() => list.loadMore()} />
	{/if}
	{#if list.loadMoreError}
		<Notice message={list.loadMoreError} variant="error" />
	{/if}
{/snippet}

{#if isEmpty}
	<EmptyState message="You have no offers." />
{:else}
	<stack-l space="var(--space-section)">
		<stack-l class={['answering', { idle: toAnswer.items.length === 0 && !outcome }]} space="var(--space-related)">
			<OfferInbox
				offers={toAnswer.items}
				groupHeading="To answer"
				{onDecide}
				{practiceName}
				{timeZone}
				{engagementHref}
				bind:outcome
			/>
			{#if toAnswer.hasMore || toAnswer.loadMoreError}
				<span class="visually-hidden" id={toAnswerMoreId}>To answer</span>
				{@render more(toAnswer, toAnswerMoreId)}
			{/if}
		</stack-l>

		{#if work.items.length > 0}
			<section aria-labelledby={workId}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
				<stack-l space="var(--space-related)">
					<Heading level={2} variant="section" text="Your work" id={workId} />
					<ul>
						{#each work.items as offer (offer.offerId)}
							<li>
								<details>
									<summary>
										<span class="line">
											<span class="name">{workName(offer)}</span>
											<span>{formatFee(offer.amountCents)}</span>
										</span>
										<span class="line muted">
											{#if offer.clientName && offer.dueMonth}<span>{dueWords(offer)}</span>{/if}
											{#if paidStatus(offer)}<span>{paidStatus(offer)}</span>{/if}
											{#if offer.endedOn}<span>Ended {formatCalendarDay(offer.endedOn)}</span>{/if}
										</span>
									</summary>
									<div class="opened">
										<SummaryList rows={workFacts(offer)} isCompact />
										{#if offer.engagementId}
											<Link href={engagementHref(offer.engagementId)} label={engagementLinkLabel(offer)} />
										{/if}
									</div>
								</details>
							</li>
						{/each}
					</ul>
					{@render more(work, workId)}
				</stack-l>
			</section>
		{/if}

		{#if closed.items.length > 0}
			<section aria-labelledby={closedId}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
				<stack-l space="var(--space-related)">
					<Heading level={2} variant="section" text="Closed" id={closedId} />
					<ul>
						{#each closedRows as offer (offer.offerId)}
							<li class="closed">
								<span class="line">
									<span class="name">{inboxBadge(offer).label}</span>
									<span>{formatFee(offer.amountCents)}</span>
								</span>
								<span class="line muted">
									<span>Sent {formatInstant(offer.offeredAt, timeZone)}</span>
									<span>Closed {closedOn(offer)}</span>
								</span>
								{#if offer.terms}<span class="line muted">{offer.terms}</span>{/if}
							</li>
						{/each}
					</ul>
					{#if closed.items.length > CLOSED_SHOWN}
						<Button
							label={isAllClosedShown ? 'Show fewer' : 'Show all'}
							variant="secondary"
							describedBy={closedId}
							onClick={() => (isAllClosedShown = !isAllClosedShown)}
						/>
					{/if}
					{#if isAllClosedShown || closed.items.length <= CLOSED_SHOWN}
						{@render more(closed, closedId)}
					{/if}
				</stack-l>
			</section>
		{/if}
	</stack-l>
{/if}

<style>
	@layer components {
		/* With nothing to answer and no outcome to say, it takes no room between the groups. */
		.answering.idle {
			display: none;
		}

		ul {
			max-inline-size: var(--measure);
			margin: 0;
			padding: var(--space-2);
			list-style: none;
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		summary,
		.closed {
			min-block-size: var(--hit-target-min);
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-field);
			overflow-wrap: anywhere;
		}

		summary {
			position: relative;
			padding-inline-start: var(--space-8);
			list-style: none;
			cursor: pointer;
		}

		summary::-webkit-details-marker {
			display: none;
		}

		summary::before {
			content: '\25B8' / '';
			position: absolute;
			inset-inline-start: var(--space-3);
			color: var(--color-on-surface-variant);
		}

		details[open] > summary::before {
			content: '\25BE' / '';
		}

		summary:hover {
			background-color: var(--color-surface-container-high);
		}

		/* Each fact stands beside the one before it, and wraps under it. */
		.line {
			display: flex;
			flex-wrap: wrap;
			column-gap: var(--space-4);
		}

		.name {
			font-weight: var(--font-weight-semibold);
		}

		.muted {
			color: var(--color-on-surface-muted);
		}

		.opened {
			padding: 0 var(--space-4) var(--space-3) var(--space-8);
		}
	}
</style>
