<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { newYorkDay } from '../dates.ts';
	import { monthName } from '../monthlyCredits.ts';
	import { money } from '../money.ts';
	import {
		engagements,
		kindLabel,
		perEngagement,
		practiceTotal,
		readUnitCost,
		sourceLabel,
		withoutLabel,
		type CostLine,
		type CostSource,
		type UnitCost
	} from '../unitCost.ts';

	let {
		month,
		onsignedout,
		fetcher = fetch
	}: { month: string | undefined; onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const check = new CheckRead<UnitCost>(() => onsignedout());
	const read = $derived(check.value);

	onMount(() => check.load(() => readUnitCost(month, fetcher)));

	const platform = (lines: CostLine[]) => lines.filter((line) => line.kind === 'platform');
	const overhead = (lines: CostLine[]) => lines.filter((line) => line.kind === 'overhead');
	const estimated = (lines: CostLine[]) => lines.filter((line) => line.source === 'estimated');
	const sourcesOf = (lines: CostLine[]): CostSource[] => lines.filter((line) => line.amountCents !== null).map((line) => line.source);
</script>

<ErrorSummary errors={check.errors} />

{#if check.state.status === 'failed'}
	<p><a href={resolve('/costs')}>Show the last month that has ended</a></p>
{/if}

{#if read}
	{@const spent = read.engagements.creditsSpent}
	{@const without = withoutLabel(read.lines)}
	{@const used = practiceTotal(read.practices)}
	<form method="get" action={resolve('/costs')} class="picker">
		<label for="month">Month</label>
		<select id="month" name="month" value={read.month}>
			{#each read.months as option (option)}
				<option value={option}>{monthName(option)}</option>
			{/each}
		</select>
		<Button label="Show month" type="submit" />
	</form>

	<div class="scroll">
		<table>
			<caption>Engagements in {monthName(read.month)}</caption>
			<thead>
				<tr>
					<th scope="col">Figure</th>
					<th scope="col" class="number">Value</th>
					<th scope="col">Source</th>
				</tr>
			</thead>
			<tbody>
				<tr>
					<th scope="row">Engagements</th>
					<td class="number">{spent}</td>
					<td>Measured</td>
				</tr>
				<tr>
					<th scope="row">Drew a granted Credit</th>
					<td class="number">{read.engagements.granted}</td>
					<td>Measured</td>
				</tr>
				<tr>
					<th scope="row">Revenue</th>
					<td class="number">{money(read.revenueCents)}</td>
					<td>Measured</td>
				</tr>
			</tbody>
		</table>
	</div>

	<div class="scroll">
		<table>
			<caption>Cost lines in {monthName(read.month)}</caption>
			<thead>
				<tr>
					<th scope="col">Vendor</th>
					<th scope="col">Kind</th>
					<th scope="col" class="number">Amount</th>
					<th scope="col">Source</th>
				</tr>
			</thead>
			<tbody>
				{#each read.lines as line (line.vendor)}
					<tr>
						<th scope="row">
							{line.vendor}
							{#if line.enteredBy && line.enteredAt}
								<small>{line.enteredBy}, {newYorkDay(line.enteredAt)}</small>
							{/if}
							{#if line.note}
								<small>{line.note}</small>
							{/if}
						</th>
						<td>{kindLabel(line.kind)}</td>
						<td class="number">
								{line.amountCents === null ? 'Not connected' : money(line.amountCents)}
								{#if line.estimateCents !== undefined}<small>Estimated {money(line.estimateCents)}</small>{/if}
							</td>
						<td>{line.amountCents === null ? '' : sourceLabel([line.source])}</td>
					</tr>
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<th scope="row">Platform total</th>
					<td></td>
					<td class="number">{money(read.totals.platformCents)}</td>
					<td>{without}</td>
				</tr>
				<tr>
					<th scope="row">Overhead total</th>
					<td></td>
					<td class="number">{money(read.totals.overheadCents)}</td>
					<td></td>
				</tr>
			</tfoot>
		</table>
	</div>
	<p><a href="{resolve('/costs/lines')}?month={encodeURIComponent(read.month)}">Enter a cost line</a></p>

	<div class="scroll">
		<table>
			<caption>Per Engagement in {monthName(read.month)}</caption>
			<thead>
				<tr>
					<th scope="col">Figure</th>
					<th scope="col" class="number">Value</th>
					<th scope="col">Across</th>
					<th scope="col">Source</th>
				</tr>
			</thead>
			<tbody>
				<tr>
					<th scope="row">Revenue</th>
					<td class="number">{perEngagement(read.perEngagement.revenueCents)}</td>
					<td>{engagements(spent)}</td>
					<td>Measured</td>
				</tr>
				<tr>
					<th scope="row">Fully loaded</th>
					<td class="number">
						{perEngagement(read.perEngagement.platformCents)}
						{#if without}<small>{without}</small>{/if}
					</td>
					<td>{engagements(spent)}</td>
					<td>{sourceLabel(sourcesOf(platform(read.lines)))}</td>
				</tr>
				<tr>
					<th scope="row">Marginal</th>
					<td class="number">{perEngagement(read.perEngagement.marginalCents)}</td>
					<td>{engagements(spent)}</td>
					<td>{sourceLabel(sourcesOf(estimated(read.lines)))}</td>
				</tr>
				<tr>
					<th scope="row">Overhead</th>
					<td class="number">{perEngagement(read.perEngagement.overheadCents)}</td>
					<td>{engagements(spent)}</td>
					<td>{sourceLabel(sourcesOf(overhead(read.lines)))}</td>
				</tr>
			</tbody>
		</table>
	</div>

		<div class="scroll">
			<table>
				<caption>Practices in {monthName(read.month)}</caption>
				<thead>
					<tr>
						<th scope="col">Practice</th>
						<th scope="col" class="number">Engagements</th>
						<th scope="col" class="number">Checks</th>
						<th scope="col" class="number">Claims</th>
						<th scope="col" class="number">ERAs</th>
						<th scope="col" class="number">Emails</th>
						<th scope="col" class="number">Marginal <small>Estimated</small></th>
						<th scope="col" class="number">Per Engagement <small>Estimated</small></th>
					</tr>
				</thead>
				<tbody>
					{#each read.practices as practice (practice.id)}
						<tr>
							<th scope="row">
								{practice.name}
								{#if practice.forTesting}<small>For testing</small>{/if}
							</th>
							<td class="number">{practice.creditsSpent}</td>
							<td class="number">{practice.eligibilityChecks}</td>
							<td class="number">{practice.claimSubmissions}</td>
								<td class="number">{practice.eras}</td>
							<td class="number">{practice.emailsSent}</td>
							<td class="number">{money(practice.marginalCents)}</td>
							<td class="number">{perEngagement(practice.marginalPerEngagementCents)}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr>
						<th scope="row">Total <small>Not for testing</small></th>
						<td class="number">{spent}</td>
						<td class="number">{used.eligibilityChecks}</td>
						<td class="number">{used.claimSubmissions}</td>
							<td class="number">{used.eras}</td>
						<td class="number">{used.emailsSent}</td>
						<td class="number">{money(read.totals.marginalCents)}</td>
						<td class="number">{perEngagement(read.perEngagement.marginalCents)}</td>
					</tr>
				</tfoot>
			</table>
		</div>
{/if}

<style>
	.picker {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
	}

	label {
		flex-basis: 100%;
		font-weight: bold;
	}

	select {
		min-block-size: var(--control-height);
		padding-inline: var(--space-2);
		color: var(--color-on-surface);
		background-color: var(--color-surface);
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius);
	}

	select:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	.scroll {
		max-inline-size: 100%;
		margin-block-start: var(--space-4);
		overflow-x: auto;
	}

	table {
		inline-size: 100%;
		border-collapse: collapse;
	}

	caption {
		padding-block-end: var(--space-2);
		font-weight: bold;
		text-align: start;
	}

	th,
	td {
		padding: var(--space-2);
		text-align: start;
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
	}

	tbody th {
		font-weight: normal;
		overflow-wrap: anywhere;
	}

	small {
		display: block;
		color: var(--color-on-surface-variant);
	}

	.number {
		text-align: end;
		font-variant-numeric: tabular-nums;
	}

	tfoot th,
	tfoot td {
		font-weight: bold;
	}

	a {
		color: var(--color-primary);
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
