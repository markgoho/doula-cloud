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
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { formatUpdated } from '#lib/practicePage.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import type { SearchPage } from '#lib/searchPage.js';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
	import {
		CHECKED,
		DOULACLOUD_FACTS,
		FIT_LINES,
		RECHECK_DUE,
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

	const price = creditPriceForCopy(versionInForce(TERMS, new Date()));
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
	<stack-l>
		<p>
			This page sets {PRODUCT_NAME} beside {comparison.tool}. Everything about {comparison.tool} is from
			its own public pages, and each line says which page and the day I read it. {comparison.tool} is
			open today. {PRODUCT_NAME} opens in January 2027.
		</p>
		<p>
			I'm Mark, and I built {PRODUCT_NAME}. Facts rechecked each quarter, next by
			<time datetime={due.datetime}>{due.text}</time>.
		</p>
	</stack-l>

	<PageSection heading={`What ${comparison.tool} says about itself`}>
		<ul class="prose-list">
			{#each comparison.facts as fact (fact.text)}
				{@const from = source(fact.source)}
				<li>
					{fact.text}
					<span class="source">
						<a href={from.url}>{from.title}</a>, checked on
						<time datetime={checked.datetime}>{checked.text}</time>.
					</span>
				</li>
			{/each}
		</ul>
	</PageSection>

	<PageSection heading={`What ${PRODUCT_NAME} does`}>
		<ul class="prose-list">
			<li>
				Each new client is {price}. One Credit covers your work with one client for one baby, and
				there is no monthly fee. Sales tax is added where it applies.
			</li>
			{#each DOULACLOUD_FACTS as line (line)}
				<li>{line}</li>
			{/each}
		</ul>
	</PageSection>

	<PageSection heading={`Where ${comparison.tool} is the better pick`}>
		<p>
			{comparison.tool} is open today and you can start with it now. {PRODUCT_NAME} opens in January
			2027.
		</p>
		{#each comparison.better as line (line)}
			<p>{line}</p>
		{/each}
		<p>
			A flat price can be cheaper than a price per client. Here is the arithmetic at {price} a Credit.
		</p>
		<ul class="prose-list">
			{#each comparison.flatPrices as flat (flat.label)}
				{@const from = source(flat.source)}
				{@const cheaper = cheaperClients(flat.yearly, credit)}
				<li>
					{flat.label} is {usd(flat.yearly)} a year. Up to {cheaper} clients a year cost less on {PRODUCT_NAME}.
					From {cheaper + 1} clients a year {PRODUCT_NAME} costs the same or more.
					<span class="source">
						<a href={from.url}>{from.title}</a>, checked on
						<time datetime={checked.datetime}>{checked.text}</time>.
					</span>
				</li>
			{/each}
		</ul>
		<p>
			These are list prices before tax. Your first three clients are free. You get them once. In
			your first year, add three clients to each count above.
		</p>
	</PageSection>

	<PageSection heading={`Where ${PRODUCT_NAME} may fit`}>
		<p>
			You pay {price} when you take on a client. If you don't take on anyone in a month, you won't be
			charged. <a href="/pay-per-client">More on the price</a>.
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
	</PageSection>

	<section>
		<stack-l>
			<p>Put your name down and I'll write to you when {PRODUCT_NAME} opens.</p>
			<WaitlistCard action={WAITLIST_FORM_ACTION} />
		</stack-l>
	</section>
</SearchPageFrame>

<style>
	li {
		overflow-wrap: anywhere;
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
