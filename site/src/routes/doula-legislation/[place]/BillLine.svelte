<!--
One bill on a place's page (#3256): its number in its own column, its title
as the link to its own page, our note or software's one-sentence summary
when it has one (#3304), then where it stands and since when, with the
stage drawn beside the words. A group that mixes sessions says which
session each bill is from. Rows are ruled by a hairline, the ledger's
language (DESIGN.md); the number column folds above the title in a narrow
column, so nothing here needs a media query (ADR-0024).
-->
<script lang="ts">
	import { chamberVersion, plainTitle, STAGE_LABELS, type ListedBill } from '#lib/legislation.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import StageTrack from '../StageTrack.svelte';

	let { bill, showSession = false }: { bill: ListedBill; showSession?: boolean } = $props();

	const stageDate = $derived(bill.stageDate === null ? undefined : formatUpdated(bill.stageDate));
	const years = $derived(
		bill.session.yearStart === bill.session.yearEnd
			? String(bill.session.yearStart)
			: `${bill.session.yearStart}-${bill.session.yearEnd}`
	);
</script>

<li class="bill">
	<span class="number" aria-hidden="true">{bill.number}</span>
	<a class="bill-link" href={bill.path}><span class="visually-hidden">{bill.number}:</span> {plainTitle(bill.title)}</a>
	{#if bill.note ?? bill.summary}
		<p class="bill-summary">{bill.note ?? bill.summary}</p>
	{/if}
	{#each bill.sameAs as other (other.path)}
		{@const label = chamberVersion(other.number, true)}
		<p class="bill-related">
			{#if label}{label} is <a href={other.path}>{other.number}</a>{:else}Same as <a href={other.path}>{other.number}</a>{/if}.
		</p>
	{/each}
	{#each bill.replaces as old (old.path)}
		{@const label = chamberVersion(old.number)}
		{@const when = old.date === undefined ? undefined : formatUpdated(old.date)}
		<p class="bill-related">
			This bill replaced <a href={old.path}>{old.number}</a>{#if label}, {label}{/if}{#if when}{#if label},{/if}&#32;on <time datetime={when.datetime}>{when.text}</time>{/if}.
		</p>
	{/each}
	<span class="bill-stage">
		<StageTrack stage={bill.stage} />
		<span
			>{STAGE_LABELS[bill.stage]}{#if stageDate}, <time datetime={stageDate.datetime}>{stageDate.text}</time
				>{/if}{showSession ? ` (${years} session)` : ''}</span
		>
	</span>
</li>

<style>
	.bill {
		display: grid;
		grid-template-columns: calc(8 * var(--digit-width)) minmax(0, 1fr);
		gap: var(--space-1) var(--space-4);
		padding-block: var(--space-4);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
		overflow-wrap: anywhere;
	}

	.number {
		font-weight: var(--text-label-weight);
		font-variant-numeric: tabular-nums;
		line-height: var(--text-subheading-leading);
	}

	.bill-link {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
		font-size: var(--text-subheading-size);
		line-height: var(--text-subheading-leading);
	}

	.bill-summary {
		grid-column: -2;
		max-inline-size: var(--measure);
	}

	.bill-related {
		grid-column: -2;
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	.bill-stage {
		grid-column: -2;
		display: grid;
		justify-items: start;
		gap: var(--space-1);
		margin-block-start: var(--space-1);
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}
</style>
