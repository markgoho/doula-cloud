<!--
/doula-legislation/<place> (#3242, #3256): one place's bills that mention
doulas. The bills that name doulas in their title or summary come first,
in groups: open, became law, adopted, and the ones that ended, which are
folded. The bills that mention doulas only in their text, such as a
budget, are folded under them. Copy: docs/copy/doula-legislation.md.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { groupBills, LEGISLATION_PATH, legislatureOf } from '#lib/legislation.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import Closing from '../Closing.svelte';
	import BillLine from './BillLine.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const checked = $derived(formatUpdated(data.checkedOn));
	const groups = $derived(groupBills(data.place.bills));
	const counts = $derived(
		[
			{ id: 'open', count: groups.open.length, label: 'Open' },
			{ id: 'law', count: groups.law.length, label: 'Became law' },
			{ id: 'adopted', count: groups.adopted.length, label: 'Adopted' },
			{ id: 'ended', count: groups.ended.length, label: 'Ended' }
		].filter((item) => item.count > 0)
	);
</script>

<SearchPageFrame page={data.page} isIndexed={data.place.aboutDoulas > 0}>
	<stack-l>
		<p>
			The bills in {legislatureOf(data.place.code)} that mention doulas, and where each one stands.
			The list is checked every week, most recently on <time datetime={checked.datetime}>{checked.text}</time>.
		</p>
		{#if counts.length > 0}
			<ul class="counts">
				{#each counts as item (item.id)}
					<li>
						<a href="#{item.id}"><span class="count">{item.count}</span> <span class="label">{item.label}</span></a>
					</li>
				{/each}
			</ul>
		{/if}
		<p><a href={LEGISLATION_PATH}>See Congress and the other states</a></p>
	</stack-l>

	{#if data.place.aboutDoulas === 0}
		<p>No bill here has doulas in its title or summary.</p>
	{/if}

	{#if groups.open.length > 0}
		<PageSection id="open" heading="Open">
			<ul class="bills">
				{#each groups.open as bill (bill.id)}
					<BillLine {bill} />
				{/each}
			</ul>
		</PageSection>
	{/if}

	{#if groups.law.length > 0}
		<PageSection id="law" heading="Became law">
			<ul class="bills">
				{#each groups.law as bill (bill.id)}
					<BillLine {bill} showSession />
				{/each}
			</ul>
		</PageSection>
	{/if}

	{#if groups.adopted.length > 0}
		<PageSection id="adopted" heading="Adopted">
			<p>Resolutions that passed. They are not laws.</p>
			<ul class="bills">
				{#each groups.adopted as bill (bill.id)}
					<BillLine {bill} showSession />
				{/each}
			</ul>
		</PageSection>
	{/if}

	{#if groups.ended.length > 0}
		<details id="ended">
			<summary>
				Ended <span class="tally">{groups.ended.length === 1 ? '1 bill' : `${groups.ended.length} bills`}</span>
			</summary>
			<ul class="bills">
				{#each groups.ended as bill (bill.id)}
					<BillLine {bill} showSession />
				{/each}
			</ul>
		</details>
	{/if}

	{#if groups.mentions.length > 0}
		<details id="mentions">
			<summary>
				Bills that mention doulas only in their text <span class="tally">{groups.mentions.length}</span>
			</summary>
			<ul class="bills">
				{#each groups.mentions as bill (bill.id)}
					<BillLine {bill} showSession />
				{/each}
			</ul>
		</details>
	{/if}

	<Closing source={data.source} />
</SearchPageFrame>

<style>
	.counts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 12ch), 1fr));
		margin: 0;
		padding: 0;
		list-style: none;
		gap: var(--border-thin);
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius);
		background: var(--color-outline-variant);
		overflow: clip;
	}

	.counts li {
		background: var(--color-surface-bright);
	}

	.counts a {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-4);
		color: var(--color-on-surface);
		text-decoration: none;
	}

	.counts a:hover .label {
		text-decoration: underline;
	}

	.count {
		order: 2;
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		font-variant-numeric: tabular-nums;
	}

	.label {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
	}

	.bills {
		display: grid;
		padding: 0;
		margin: 0;
		list-style: none;
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
	}

	details {
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
		padding-block-start: var(--space-4);
	}

	summary {
		cursor: pointer;
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
	}

	.tally {
		color: var(--color-on-surface-variant);
		font-weight: normal;
		font-variant-numeric: tabular-nums;
	}

	.tally::before {
		content: '· ';
	}

	details > .bills {
		margin-block-start: var(--space-4);
	}
</style>
