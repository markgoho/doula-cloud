<!--
@component
One comparison page (#3085, ADR-0069), written to a doula who searched for
another tool by name (ADR-0088). It argues one thing, what a birth needs or
what a quiet month costs, and says near the end when to pick the other tool.
It links to no other tool. Copy, the reason for each line and where each
outside fact was read: docs/copy/compare-<tool>.md.

The price of a Credit is printed from the Terms in force (#1841), and so is
the count of births at which the other tool costs less.
-->
<script lang="ts">
	import EntrySection from '#lib/components/EntrySection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistPanel from '#lib/components/WaitlistPanel.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import type { SearchPage } from '#lib/searchPage.js';
	import { CHECKED, cheaperClients, dollars, type Comparison } from './comparison.js';

	interface Properties {
		page: SearchPage;
		comparison: Comparison;
	}

	let { page, comparison }: Properties = $props();

	const terms = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(terms);
	const checked = formatUpdated(CHECKED);
	// The first count of births a year at which the other tool costs less.
	const breakEven = $derived(cheaperClients(comparison.yearly, dollars(price)) + 1);
</script>

{#snippet needs()}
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
{/snippet}

<SearchPageFrame {page}>
	{#snippet pitch()}
		{#each comparison.opening as line (line)}
			<p class="lead">{line}</p>
		{/each}
		<p>{PRODUCT_NAME} is software for running a doula practice, and it opens in January 2027.</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}

	{#if !comparison.isPriceFirst}{@render needs()}{/if}

	<EntrySection heading="You pay for births, not months">
		<p>{PRODUCT_NAME} is {price} for each birth you take on. If you don't take on anyone in a month, you won't be charged.</p>
		<p>
			Six births is {creditPriceForCopy(terms, 6)} a year. In your first year it's {creditPriceForCopy(terms, 3)},
			because your first three are free.
		</p>
		<p>{comparison.charges}</p>
		<p>{comparison.team} On {PRODUCT_NAME}, adding another doula to your practice doesn't change what you pay.</p>
	</EntrySection>

	{#if comparison.isPriceFirst}{@render needs()}{/if}

	<EntrySection heading="Try it on your next client">
		<p>
			You can't import clients from another tool. Let the births you have now finish where they are, and move over
			with your next client.
		</p>
		{#if comparison.refund}<p>{comparison.refund}</p>{/if}
		<p>
			I'm Mark, and I built {PRODUCT_NAME}. You buy a Credit for each birth, and it's spent once you use it. I'll refund
			any you've bought and haven't used, up to three years after the day you bought it.
		</p>
		<p>
			You can download everything and delete your practice yourself, without a call. If you want a refund, ask before
			you delete. <a href="/pay-per-birth">How paying by the birth works</a>
		</p>
	</EntrySection>

	<EntrySection heading={`When to pick ${comparison.tool} instead`}>
		<p>
			If you take on {breakEven} births a year or more, and price is what decides it, {comparison.tool} costs less.
			In your first year it costs less from {breakEven + 3}, because your first three here are free. Postpartum care you
			sell on its own counts as a birth.
		</p>
		<p>Also pick {comparison.tool} if {comparison.better}. {PRODUCT_NAME} doesn't have those.</p>
		<p>
			{PRODUCT_NAME} also doesn't {comparison.missing}. It runs in the browser, on your phone or your computer.
		</p>
		<p class="read">
			What this page says about {comparison.tool} is from its own website, checked on
			<time datetime={checked.datetime}>{checked.text}</time>. Prices are before tax. I check this page again every
			three months.
		</p>
	</EntrySection>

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
