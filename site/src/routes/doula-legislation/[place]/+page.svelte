<!--
/doula-legislation/<place> (#3242): one place's bills that mention doulas,
by session, newest first. Bills that name doulas in their title or
summary come first; the ones that mention doulas only in their text,
such as a budget, are folded under them. Copy:
docs/copy/doula-legislation.md.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import { LEGISLATION_PATH, legislatureOf, sessions } from '#lib/legislation.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import Credit from '../Credit.svelte';
	import Bill from './Bill.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const checked = $derived(formatUpdated(data.checkedOn));
	const groups = $derived(sessions(data.place.bills));
</script>

<SearchPageFrame page={data.page} isIndexed={data.place.aboutDoulas > 0}>
	<stack-l>
		<p>
			The bills in {legislatureOf(data.place.code)} that mention doulas, and where each one stands.
			The list is checked every week, most recently on <time datetime={checked.datetime}>{checked.text}</time>.
		</p>
		<p><a href={LEGISLATION_PATH}>See Congress and the other states</a></p>
	</stack-l>

	{#each groups as group (group.title)}
		<PageSection heading={group.title}>
			{#if group.adjourned}
				<p>This session has adjourned.</p>
			{/if}
			{#if group.about.length === 0}
				<p>No bill in this session has doulas in its title or summary.</p>
			{/if}
			{#each group.about as bill (bill.id)}
				<Bill {bill} />
			{/each}
			{#if group.mentions.length > 0}
				<details>
					<summary>
						{group.mentions.length === 1
							? '1 more bill mentions doulas only in its text'
							: `${group.mentions.length} more bills mention doulas only in their text`}
					</summary>
					<stack-l>
						{#each group.mentions as bill (bill.id)}
							<Bill {bill} />
						{/each}
					</stack-l>
				</details>
			{/if}
		</PageSection>
	{/each}

	<PageSection heading="Where this comes from">
		<p>
			The last action comes from the legislature's own record. If something here disagrees with the
			legislature's page, the legislature's page is right. Please
			<a href="mailto:hello@doula.cloud">email me</a> when you see that.
		</p>
		<Credit source={data.source} />
	</PageSection>

	<PageSection heading="About {PRODUCT_NAME}">
		<p>
			I'm Mark, and I'm building {PRODUCT_NAME}, software for running a doula practice. {PRODUCT_NAME}
			opens in January 2027.
		</p>
	</PageSection>
</SearchPageFrame>

<style>
	summary {
		cursor: pointer;
	}

	details > stack-l {
		margin-block-start: var(--space-related);
	}
</style>
