<!--
@component
The price as the bill a Practice would get: one row for each of the three
free clients, the price of each one after, and a month with none. Every
amount is printed from the Terms in force (#1841).
-->
<script lang="ts">
	interface Properties {
		price: string;
		nothing: string;
	}

	let { price, nothing }: Properties = $props();
</script>

<div class="bill">
	<table>
		<caption>What you pay</caption>
		<tbody>
			<tr>
				<th scope="row">Your first client</th>
				<td>{nothing}</td>
			</tr>
			<tr>
				<th scope="row">Your second client</th>
				<td>{nothing}</td>
			</tr>
			<tr>
				<th scope="row">Your third client</th>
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
				<td>Included</td>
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
	.bill {
		padding: var(--space-5) var(--page-gutter);
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius);
		background: var(--color-surface-bright);
	}

	table {
		inline-size: 100%;
		border-collapse: collapse;
	}

	caption {
		padding-block-end: var(--space-3);
		border-block-end: var(--border-thin) solid var(--color-outline);
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
		letter-spacing: var(--text-subheading-tracking);
		text-align: start;
	}

	th,
	td {
		padding-block: var(--space-3);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		vertical-align: baseline;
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
		font-size: var(--text-display-size);
		font-variant-numeric: tabular-nums;
		line-height: var(--text-display-leading);
		letter-spacing: var(--text-display-tracking);
		text-align: end;
		white-space: nowrap;
	}

	.paid th,
	.paid td {
		color: var(--color-on-surface);
		font-weight: var(--text-display-weight);
	}

	tfoot td {
		padding-block-end: 0;
		border-block-end: 0;
		color: var(--color-on-surface-muted);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
		letter-spacing: var(--text-meta-tracking);
	}
</style>
