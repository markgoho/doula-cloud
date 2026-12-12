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
	const summary = $derived(
		[
			{ id: 'open', count: groups.open.length, text: `${groups.open.length} open` },
			{ id: 'law', count: groups.law.length, text: `${groups.law.length} became law` },
			{ id: 'adopted', count: groups.adopted.length, text: `${groups.adopted.length} adopted` },
			{ id: 'ended', count: groups.ended.length, text: `${groups.ended.length} ended` },
			{ id: 'mentions', count: groups.mentions.length, text:
					groups.mentions.length === 1
						? '1 mentions doulas only in its text'
						: `${groups.mentions.length} mention doulas only in their text`
			}
		].filter((item) => item.count > 0)
	);
</script>

<SearchPageFrame page={data.page} isIndexed={data.place.aboutDoulas > 0}>
	<stack-l>
		<p>
			The bills in {legislatureOf(data.place.code)} that mention doulas, and where each one stands.
			The list is checked every week, most recently on <time datetime={checked.datetime}>{checked.text}</time>.
		</p>
		<ul class="summary">
			{#each summary as item (item.id)}
				<li><a href="#{item.id}">{item.text}</a></li>
			{/each}
		</ul>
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
				{groups.ended.length === 1 ? '1 bill ended' : `${groups.ended.length} bills ended`}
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
				{groups.mentions.length === 1
					? '1 more bill mentions doulas only in its text'
					: `${groups.mentions.length} more bills mention doulas only in their text`}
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
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		padding: 0;
		list-style: none;
	}

	.bills {
		display: grid;
		gap: var(--space-related);
		padding: 0;
		list-style: none;
	}

	summary {
		cursor: pointer;
	}

	details > .bills {
		margin-block-start: var(--space-related);
	}
</style>
