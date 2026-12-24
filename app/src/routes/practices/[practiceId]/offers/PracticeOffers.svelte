<script lang="ts">
	/*
	 * The Offers a Practice is waiting on, for an Owner or an Admin (#4360):
	 * Waiting for an answer, one row for each piece of work with each Doula
	 * asked under it, then No answer, the work whose Offers closed with nobody
	 * on it. A row opens that Client's Offers, and an empty group is not drawn.
	 */
	import { formatInstant } from '#lib/dates.js';
	import { kindLabel } from '#lib/engagementRequest.js';
	import { answerByLine, type WaitingWork } from '#lib/offer.js';
	import { NO_DOULA_REASONS } from '#lib/overview.js';
	import type { PaginatedList } from '#lib/paginatedList.svelte.js';
	import type { NoDoulaItem } from '#lib/practiceLanding.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ListRow from '#lib/components/molecules/ListRow.svelte';
	import StaffName from '#lib/components/molecules/StaffName.svelte';

	let {
		waiting,
		unanswered,
		timeZone,
		offersHref
	}: {
		waiting: PaginatedList<WaitingWork>;
		unanswered: PaginatedList<NoDoulaItem>;
		timeZone: string;
		offersHref: (engagementId: string) => string;
	} = $props();

	const uid = $props.id();
	const waitingId = `${uid}-waiting`;
	const unansweredId = `${uid}-unanswered`;

	// Reopened care, and care nobody was asked about, carry a time that is not theirs.
	function closedWhen({ reason, at }: NoDoulaItem): string {
		return reason === 'care_reopened' || reason === 'not_offered' ? '' : formatInstant(at, timeZone);
	}
</script>

{#snippet doula(staffId: string | undefined, name: string)}
	{#if staffId}<StaffName {staffId} {name} />{:else if name}<span class="address">{name}</span>{/if}
{/snippet}

{#snippet more(list: { hasMore: boolean; isLoadingMore: boolean; loadMoreError: string; loadMore: () => Promise<void> }, headingId: string)}
	{#if list.hasMore}
		<Button label="Load more" variant="secondary" describedBy={headingId} loading={list.isLoadingMore} onClick={() => list.loadMore()} />
	{/if}
	{#if list.loadMoreError}
		<Notice message={list.loadMoreError} variant="error" />
	{/if}
{/snippet}

{#if waiting.items.length > 0}
	<section aria-labelledby={waitingId}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<stack-l space="var(--space-related)">
			<Heading level={2} variant="section" text="Waiting for an answer" id={waitingId} />
			<ul>
				{#each waiting.items as work (work.engagementId)}
					<li>
						<ListRow href={offersHref(work.engagementId)} name={work.clientName}>
							{#snippet detail()}
								<span class="fact">{kindLabel(work.kind)}</span>
								{#each work.offers as offer (offer.offerId)}
									<span class="line">
										{@render doula(offer.staffId, offer.name)}
										<span>Answer by {answerByLine(offer, timeZone)}</span>
									</span>
								{/each}
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
			{@render more(waiting, waitingId)}
		</stack-l>
	</section>
{/if}

{#if unanswered.items.length > 0}
	<section aria-labelledby={unansweredId}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<stack-l space="var(--space-related)">
			<Heading level={2} variant="section" text="No answer" id={unansweredId} />
			<ul>
				{#each unanswered.items as item (item.engagementId)}
					<li>
						<ListRow href={offersHref(item.engagementId)} name={item.clientName}>
							{#snippet detail()}
								<span class="fact">{kindLabel(item.kind)}, {NO_DOULA_REASONS[item.reason]}</span>
								<span class="line">
									{@render doula(item.staffId, item.name)}
									<span>{closedWhen(item)}</span>
								</span>
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
			{@render more(unanswered, unansweredId)}
		</stack-l>
	</section>
{/if}

<style>
	@layer components {
		ul {
			max-inline-size: var(--measure);
			margin: 0;
			padding: var(--space-2);
			list-style: none;
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.fact {
			display: block;
		}

		/* An address has no circle, and is still who: a name's color, not the when's. */
		.address {
			min-inline-size: 0;
			color: var(--color-on-surface);
		}

		/* Who, then when: beside each other, and when under who where narrow. */
		.line {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			column-gap: var(--space-3);
			padding-block-start: var(--space-2);
		}
	}
</style>
