<!--
/tools/contractor-doula-pay (#3091, ADR-0069): what a contractor is paid and
what the agency keeps, from a package fee and a split. Copy:
docs/copy/contractor-doula-pay.md. It states no outside fact, so it has no
sources.

The worked example is plain HTML and reads with the script off. The
calculator under it is added by script and reads the same pay.ts.
-->
<script lang="ts">
	import Notice from '$ui/atoms/Notice.svelte';
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
	import Calculator from './Calculator.svelte';
	import { EXAMPLE, formatCents, payPerMonth } from './pay.js';
	import page from './search.js';

	const example = payPerMonth(EXAMPLE.feeCents, EXAMPLE.split, EXAMPLE.clients);
	const percent = EXAMPLE.split.value / 100;
</script>

<SearchPageFrame {page}>
	<p>
		Enter a package fee and what you pay a contractor doula. You'll see what you pay the contractor and what
		your agency keeps, for one client and for a month of clients.
	</p>

	<Notice
		variant="info"
		message="This only does the arithmetic and doesn't cover taxes or whether a doula is a contractor or an employee."
	/>

	<PageSection heading="An example">
		<p>
			A client's package is {formatCents(EXAMPLE.feeCents)}. You pay the contractor {percent}% of it.
			In a month, {EXAMPLE.clients} clients book that package.
		</p>
		<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- static page and a plain table that reads with the script off; DataTable draws a second, hidden record tree of the same words at every width, which a crawler and a text search would read twice (#3578) -->
		<table>
			<caption>{formatCents(EXAMPLE.feeCents)} package, {percent}% to the contractor</caption>
			<thead>
				<tr>
					<th scope="col"></th>
					<th scope="col">You pay the contractor</th>
					<th scope="col">You keep</th>
				</tr>
			</thead>
			<tbody>
				<tr>
					<th scope="row">For each client</th>
					<td>{formatCents(example.perClient.contractorCents)}</td>
					<td>{formatCents(example.perClient.agencyCents)}</td>
				</tr>
				<tr>
					<th scope="row">For {example.clients} clients in a month</th>
					<td>{formatCents(example.contractorCents)}</td>
					<td>{formatCents(example.agencyCents)}</td>
				</tr>
			</tbody>
		</table>
		<p>
			If you pay the contractor a flat {formatCents(50_000)} for each client instead, you keep {formatCents(
				EXAMPLE.feeCents - 50_000
			)} of each package.
		</p>
	</PageSection>

	<PageSection heading="Try your own numbers">
		<Calculator />
	</PageSection>

	<PageSection heading="Agree on the fee before the birth">
		<p>
			In {PRODUCT_NAME}, a contractor sees the fee on the offer before accepting a birth, and you record what you paid and
			when. It doesn't send the money for you.
			<a href="/contractor-doulas">Working with contractors</a>
		</p>
		<p>
			I'm Mark, and I'm building {PRODUCT_NAME}. It's software for running a doula practice, and it opens in
			January 2027. Put your name down and I'll write to you when it opens.
		</p>
	</PageSection>

	<WaitlistCard action={WAITLIST_FORM_ACTION} />
</SearchPageFrame>

<style>
	table {
		min-inline-size: min(100%, var(--page-measure, var(--measure)));
		border-collapse: collapse;
	}

	caption {
		padding-block-end: var(--space-2);
		text-align: start;
		color: var(--color-on-surface-variant);
	}

	th,
	td {
		padding: var(--space-3) var(--space-2);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		text-align: start;
		vertical-align: top;
	}

	/* An amount never breaks mid-number; the label column takes the squeeze. */
	td {
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	th[scope='row'] {
		font-weight: normal;
	}

	thead th {
		font-weight: var(--text-label-weight);
	}
</style>
