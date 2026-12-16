<!--
@component
The price as the bill a Practice would get, drawn as a receipt with a torn
edge: the three free clients, the price of each one after, and a month with
none. Every amount is printed from the Terms in force (#1841).

It is a table, so each line reads as a label and its amount. The caption is
the receipt's head, with the mark beside it.
-->
<script lang="ts">
	import SiteMark from '#lib/components/SiteMark.svelte';

	interface Properties {
		price: string;
		nothing: string;
	}

	let { price, nothing }: Properties = $props();
</script>

<div class="bill">
	<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- static page and a plain table that reads with the script off; DataTable draws a second, hidden record tree of the same words at every width, which a crawler and a text search would read twice (#3578) -->
	<table>
		<caption><span class="head"><SiteMark height={28} />What you pay</span></caption>
		<tbody>
			<tr>
				<th scope="row">Your first three clients</th>
				<td>{nothing}</td>
			</tr>
			<tr class="paid">
				<th scope="row">Each client after that</th>
				<td>{price}</td>
			</tr>
			<tr>
				<th scope="row">A month when you take on no new client</th>
				<td>{nothing}</td>
			</tr>
			<tr>
				<th scope="row">Every feature</th>
				<td class="word">Included</td>
			</tr>
		</tbody>
		<tfoot>
			<tr>
				<td colspan="2">Sales tax is added where it applies.</td>
			</tr>
		</tfoot>
	</table>
</div>

<style>
	/* The torn edge: a mask of triangles along the bottom, each as wide as
	   twice its own height. */
	.bill {
		--tooth: var(--space-3);
		padding: var(--space-4) clamp(var(--space-4), 5cqi, var(--space-6)) calc(var(--space-4) + var(--tooth) * 2);
		border-radius: var(--radius-field) var(--radius-field) 0 0;
		background: var(--color-surface-bright);
		mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% 100% / calc(2 * var(--tooth)) 100%; /* tokens:ignore -- a mask's own transparent and opaque stops, not a color */
	}

	table {
		inline-size: 100%;
		border-collapse: collapse;
	}

	caption {
		padding-block-end: var(--space-4);
		border-block-end: var(--border-active) dashed var(--color-outline-variant);
		color: var(--color-on-surface-variant);
		text-align: start;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	th,
	td {
		padding-block: var(--space-4);
		vertical-align: baseline;
	}

	tbody tr + tr > * {
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	th {
		padding-inline-end: var(--space-4);
		font-size: var(--text-subheading-size);
		font-weight: var(--text-body-weight);
		line-height: var(--text-subheading-leading);
		text-align: start;
	}

	tbody td {
		color: var(--color-on-surface-variant);
		font-size: var(--text-heading-size);
		font-variant-numeric: tabular-nums;
		font-weight: var(--font-weight-medium);
		line-height: 1.1;
		letter-spacing: var(--text-heading-tracking);
		text-align: end;
		white-space: nowrap;
	}

	tbody td.word {
		font-size: var(--text-subheading-size);
		letter-spacing: var(--text-body-tracking);
	}

	.paid th {
		color: var(--color-on-surface);
		font-weight: var(--font-weight-semibold);
	}

	.paid td {
		/* tokens:ignore -- the figure the receipt exists to show, past the
		   display step, for this one receipt alone. */
		font-size: clamp(2.5rem, 1.5rem + 5cqi, 4.75rem);
		font-weight: 700;
		letter-spacing: -0.05em;
		color: var(--color-primary);
	}

	tfoot td {
		padding-block-end: 0;
		border-block-start: var(--border-active) dashed var(--color-outline-variant);
		color: var(--color-on-surface-muted);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
		letter-spacing: var(--text-meta-tracking);
	}
</style>
