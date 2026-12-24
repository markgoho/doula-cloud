<!--
@component
One comparison page (#3085, ADR-0069): what another tool's own public pages
say, what DoulaCloud does, where that tool is the better pick, and where
DoulaCloud may fit. Each outside fact carries its source and the day it was
read. Copy and the reason for each line: docs/copy/compare-<tool>.md.

The price of a Credit is printed from the Terms in force (#1841), and so is
the arithmetic that sets a flat price beside it, so a rise changes this page
with no edit to it.
-->
<script lang="ts">
	import EntryPoint from '../../../prototype-ask/EntryPoint.svelte'; // PROTOTYPE (#4427)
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

	function source(key: string) {
		const found = comparison.sources[key];
		if (found === undefined) throw new Error(`${comparison.tool}: no source "${key}"`);
		return found;
	}
</script>

<SearchPageFrame {page}>
	{#snippet pitch()}
		<p class="lead">
			This page sets {PRODUCT_NAME} beside {comparison.tool}. Everything about {comparison.tool} is from
			its own public pages, and each line says which page and the day I read it. {comparison.tool} is
			open today. {PRODUCT_NAME} opens in January 2027.
		</p>
		<p>
			I'm Mark, and I built {PRODUCT_NAME}. Facts rechecked each quarter, next by
			<time datetime={due.datetime}>{due.text}</time>.
		</p>
	{/snippet}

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
	</EntrySection>

	<EntrySection heading={`What ${PRODUCT_NAME} does`}>
		<ul class="prose-list">
			<li>
				{price} for each birth you take on. That's one Credit, and there is no monthly fee. Sales
				tax is added where it applies.
			</li>
			{#each [...DOULACLOUD_FACTS, baaLine(terms)] as line (line)}
				<li>{line}</li>
			{/each}
		</ul>
	</EntrySection>

	<EntrySection heading={`Where ${comparison.tool} is the better pick`}>
		<p>
			{comparison.tool} is open today and you can start with it now. {PRODUCT_NAME} opens in January
			2027.
		</p>
		{#each comparison.better as line (line)}
			<p>{line}</p>
		{/each}
		<p>
			A flat price can be cheaper than a price for each birth. Here is the arithmetic at {price} a Credit.
		</p>
		<ul class="prose-list">
			{#each comparison.flatPrices as flat (flat.label)}
				{@const from = source(flat.source)}
				{@const cheaper = cheaperClients(flat.yearly, credit)}
				<li>
					{flat.label} is {usd(flat.yearly)} a year. Up to {cheaper} births a year cost less on {PRODUCT_NAME}.
					From {cheaper + 1} births a year {PRODUCT_NAME} costs the same or more.
					<span class="source">
						<a href={from.url} rel="noreferrer">{from.title}</a>, checked on
						<time datetime={checked.datetime}>{checked.text}</time>.
					</span>
				</li>
			{/each}
		</ul>
		<p>
			These are list prices before tax. Your first three births are free. You get them once. In
			your first year, add three births to each count above.
		</p>
	</EntrySection>

	<EntrySection heading={`Where ${PRODUCT_NAME} may fit`}>
		<p>
			{price} for each birth you take on. If you don't take on anyone in a month, you won't be
			charged. <a href="/pay-per-birth">More on the price</a>.
		</p>
		{#each comparison.fit as line (line)}
			<p>{line}</p>
		{/each}
		<p>Here is more of what {PRODUCT_NAME} does.</p>
		<ul class="prose-list">
			{#each FIT_LINES as line (line.label)}
				<li>
					<strong>{line.label}</strong>
					{line.text}
					{#if line.more}<a href={line.more.href}>{line.more.text}</a>.{/if}
				</li>
			{/each}
		</ul>
	</EntrySection>

	<EntryPoint
		heading="Ask about DoulaCloud"
		questions={[`How is it different from ${comparison.tool}?`, 'Can my clients book a visit?', 'What does it cost?']}
	/>

	<WaitlistPanel>
		<p class="lead">Put your name down and I'll write to you when {PRODUCT_NAME} opens.</p>
	</WaitlistPanel>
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
