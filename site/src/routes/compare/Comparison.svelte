<!--
@component
One comparison page (#3085, ADR-0069), written to a doula who searched for
another tool by name (ADR-0088). It says what a birth needs, what New York
Medicaid billing does and what a birth costs. It links to no other tool, and
nothing on it gives a reason to pick one: what DoulaCloud doesn't do is on
/pay-per-birth. Copy, the reason for each line and where each outside fact was
read: docs/copy/compare-<tool>.md.

The price of a Credit is printed from the Terms in force (#1841).
-->
<script lang="ts">
	import AskLine from '#lib/components/AskLine.svelte';
	import EntrySection from '#lib/components/EntrySection.svelte';
	import MedicaidBilling from '#lib/components/MedicaidBilling.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistPanel from '#lib/components/WaitlistPanel.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import type { SearchPage } from '#lib/searchPage.js';
	import { CHECKED, type Comparison } from './comparison.js';

	interface Properties {
		page: SearchPage;
		comparison: Comparison;
	}

	let { page, comparison }: Properties = $props();

	const terms = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(terms);
	const checked = formatUpdated(CHECKED);
</script>

<SearchPageFrame {page}>
	{#snippet pitch()}
		{#each comparison.opening as line (line)}
			<p class="lead">{line}</p>
		{/each}
		<p>{comparison.alternative}, and it opens in January 2027.</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}

	<EntrySection heading={comparison.needs.heading}>
		{#if comparison.needs.intro}<p>{comparison.needs.intro}</p>{/if}
		<ul class="prose-list">
			{#each comparison.needs.points as point (point.lead)}
				<li>
					<strong>{point.lead}</strong>
					{point.text}
					{#if point.more}<a href={point.more.href}>{point.more.text}</a>{/if}
				</li>
			{/each}
		</ul>
	</EntrySection>

	<MedicaidBilling theirs={comparison.claims} />

	<EntrySection heading="You pay for births, not months">
		<p>{PRODUCT_NAME} is {price} for each birth you take on. If you don't take on anyone in a month, you won't be charged.</p>
		<p>
			That covers the contract, the birth plan, on-call days, messages and invoices, for you and every doula in your practice, and New
			York Medicaid claims once I've turned them on for you.
		</p>
		<p>
			Six births is {creditPriceForCopy(terms, 6)} a year. In your first year it's {creditPriceForCopy(terms, 3)},
			because your first three are free. Postpartum care you sell on its own counts as a birth.
		</p>
		<p>{comparison.charges}</p>
		<p>{comparison.team} On {PRODUCT_NAME}, another doula in your practice doesn't change the price.</p>
	</EntrySection>

	<EntrySection heading="Try it on your next client">
		<p>
			You can't import clients from another tool, and you don't have to move everything over. Let the births you have now finish where they are, and start with your
			next client.
		</p>
		<AskLine line="ask-needs" />
		<p>
			I'm Mark, and I built {PRODUCT_NAME}. You buy a Credit for each birth, and it's spent once you use it. I'll refund
			any you've bought and haven't used, up to three years after the day you bought it.
			{comparison.refund}
		</p>
		<p>
			You can download everything and delete your practice yourself, without a call. If you want a refund, ask before
			you delete. <a href="/pay-per-birth">What {PRODUCT_NAME} does and doesn't do</a>
		</p>
	</EntrySection>

	<p class="read">
		What this page says about {comparison.tool} is from its own website, checked on
		<time datetime={checked.datetime}>{checked.text}</time>. Prices are before tax. I check this page again every three
		months.
	</p>

	<div id="waitlist">
		<WaitlistPanel>
			<p class="lead">
				Put your name down and I'll write to you when it opens. You're only joining the waitlist. When it opens,
				you can set up your practice without a credit card.
			</p>
		</WaitlistPanel>
	</div>
</SearchPageFrame>

<style>
	.read {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
		letter-spacing: var(--text-meta-tracking);
	}
</style>
