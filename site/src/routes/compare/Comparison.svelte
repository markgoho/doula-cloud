<!--
@component
One comparison page (#3085, ADR-0069): what another tool's own public pages
say, what DoulaCloud does, who should pick that tool, and who should pick
DoulaCloud, which comes first (ADR-0088). Each outside fact carries its source and the day it was
read. Copy and the reason for each line: docs/copy/compare-<tool>.md.

The price of a Credit is printed from the Terms in force (#1841), and so is
the arithmetic that sets a flat price beside it, so a rise changes this page
with no edit to it.
-->
<script lang="ts">
	import EntrySection from '#lib/components/EntrySection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistPanel from '#lib/components/WaitlistPanel.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import type { SearchPage } from '#lib/searchPage.js';
	import {
		CHECKED,
		DOULACLOUD_FACTS,
		DOULACLOUD_LIMITS,
		FIT_LINES,
		RECHECK_DUE,
		baaLine,
		cheaperClients,
		dollars,
		usd,
		type Comparison
	} from './comparison.js';

	interface Properties {
		page: SearchPage;
		comparison: Comparison;
	}

	let { page, comparison }: Properties = $props();

	const terms = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(terms);
	const credit = dollars(price);
	const checked = formatUpdated(CHECKED);
	const due = formatUpdated(RECHECK_DUE);
	// Where the tool's lowest price starts to cost less than a Credit a birth.
	const cheapestCount = cheaperClients(Math.min(...comparison.flatPrices.map(({ yearly }) => yearly)), credit);

	function source(key: string) {
		const found = comparison.sources[key];
		if (found === undefined) throw new Error(`${comparison.tool}: no source "${key}"`);
		return found;
	}
</script>

<SearchPageFrame {page}>
	{#snippet pitch()}
		<p class="lead">
			{comparison.billing} {PRODUCT_NAME} is {price} for each birth you take on. Which one costs less depends on
			how many births you take in a year.
		</p>
		<p class="lead">
			I'm Mark, and I built {PRODUCT_NAME}, so check what I say. Everything here about {comparison.tool} is from
			its own public pages, with a link to each.
		</p>
		<p>{PRODUCT_NAME} is software for running a doula practice, and it opens in January 2027.</p>
		<a class="start" href="#waitlist">Join the waitlist</a>
	{/snippet}

	<EntrySection heading={`Pick ${comparison.tool} if`}>
		<ul class="prose-list">
			<li>You take on {cheapestCount + 1} births a year or more, and price is what decides it. (In your first year, {cheapestCount + 4}, because three are free.)</li>
			{#each comparison.better as line (line)}
				<li>{line}</li>
			{/each}
			<li>You want to start today. {PRODUCT_NAME} opens in January 2027.</li>
		</ul>
	</EntrySection>

	<EntrySection heading={`Pick ${PRODUCT_NAME} if`}>
		<ul class="prose-list">
			<li>There are months when you don't take on anyone. You won't be charged for those.</li>
			{#each FIT_LINES as line (line.text)}
				<li>
					{line.text}
					{#if line.more}<a href={line.more.href}>{line.more.text}</a>{/if}
				</li>
			{/each}
		</ul>
		<p>{comparison.team}</p>
		<p>
			{comparison.tool} may do some of these too. I only read the pages linked here, so ask them about the one
			you need.
		</p>
	</EntrySection>

	<EntrySection heading="What a year costs">
		<p>
			Count the births you took on last year. At {price} each, six births is {creditPriceForCopy(terms, 6)} and
			twelve is {creditPriceForCopy(terms, 12)}.
		</p>
		<ul class="prose-list">
			{#each comparison.flatPrices as flat (flat.label)}
				{@const from = source(flat.source)}
				{@const cheaper = cheaperClients(flat.yearly, credit)}
				<li>
					{flat.label}: {usd(flat.yearly)} a year. Up to {cheaper} births a year cost less on {PRODUCT_NAME}.
					From {cheaper + 1} births a year {PRODUCT_NAME} costs the same or more.
					<span class="source">
						<a href={from.url} rel="noreferrer">{from.title}</a>, checked on
						<time datetime={checked.datetime}>{checked.text}</time>.
					</span>
				</li>
			{/each}
		</ul>
		<p>
			These are list prices before tax. Your first three births on {PRODUCT_NAME} are free, so in your first year take {creditPriceForCopy(terms, 3)} off the {PRODUCT_NAME} side.
		</p>
	</EntrySection>

	<EntrySection heading={`What ${comparison.tool} says about itself`}>
		<ul class="prose-list">
			{#each comparison.facts as fact (fact.text)}
				{@const from = source(fact.source)}
				<li>
					{fact.text}
					<span class="source">
						<a href={from.url} rel="noreferrer">{from.title}</a>, checked on
						<time datetime={checked.datetime}>{checked.text}</time>.
					</span>
				</li>
			{/each}
		</ul>
		<p>
			I check these facts again every three months, next by
			<time datetime={due.datetime}>{due.text}</time>.
		</p>
	</EntrySection>

	<EntrySection heading={`What ${PRODUCT_NAME} does`}>
		<ul class="prose-list">
			{#each [...DOULACLOUD_FACTS, baaLine(terms)] as line (line)}				<li>{line}</li>
			{/each}
		</ul>
	</EntrySection>

	<EntrySection heading="What {PRODUCT_NAME} doesn't do">
		<ul class="prose-list">
			{#each DOULACLOUD_LIMITS as line (line)}
				<li>{line}</li>
			{/each}
		</ul>
	</EntrySection>

	<EntrySection heading="If you change your mind">
		<p>
			I'll refund any Credit you've bought and haven't used, up to three years after the day you bought it. Just
			email me, you don't need a reason. A Credit is what pays for one birth.
		</p>
		<p>
			You can download everything and delete your practice yourself, without a call. If you want a refund, ask before you delete.
			<a href="/pay-per-birth">How paying by the birth works</a>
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
	li {
		overflow-wrap: anywhere;
	}

	li:has(> .source) + li {
		margin-block-start: var(--space-4);
	}

	/* Each fact leads, and where it was read sits under it, quieter. */
	.source {
		display: block;
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
		letter-spacing: var(--text-meta-tracking);
	}
</style>
