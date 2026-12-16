<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import Select from '$ui/atoms/Select.svelte';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { monthName, readMonthlyCredits, type MonthlyCredits } from '../monthlyCredits.ts';
	import { practiceLabel } from '../practices.ts';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	let {
		month,
		onsignedout,
		fetcher = fetch
	}: { month: string | undefined; onsignedout: () => void; fetcher?: typeof fetch } = $props();

	const check = new CheckRead<MonthlyCredits>(() => onsignedout());
	const read = $derived(check.value);

	onMount(() => check.load(() => readMonthlyCredits(month, fetcher)));
</script>

<ErrorSummary errors={check.errors} />

{#if check.state.status === 'failed'}
	<p><a href={resolve('/credits')}>Show the last month that has ended</a></p>
{/if}

{#if read}
	<form method="get" action={resolve('/credits')} class="picker">
		<label for="month">Month</label>
		<Select
			id="month"
			name="month"
			options={read.months.map((option) => ({ value: option, label: monthName(option) }))}
			value={read.month}
		/>
		<Button label="Show month" type="submit" variant="secondary" />
	</form>

	{#if read.practices.length === 0}
		<p>No Practice had signed up by the end of {monthName(read.month)}.</p>
	{:else}
		<div class="table-scroll">
			<table class="quiet">
				<caption>Credits in {monthName(read.month)}</caption>
				<thead>
					<tr>
						<th scope="col">Practice</th>
						<th scope="col" class="number">Credits bought</th>
						<th scope="col" class="number">Credits spent</th>
					</tr>
				</thead>
				<tbody>
					{#each read.practices as practice (practice.id)}
						<tr>
							<th scope="row">{practiceLabel(practice)}</th>
							<td class="number">{practice.creditsBought}</td>
							<td class="number">{practice.creditsSpent}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr>
						<th scope="row">Total</th>
						<td class="number">{read.totals.creditsBought}</td>
						<td class="number">{read.totals.creditsSpent}</td>
					</tr>
				</tfoot>
			</table>
		</div>
		<p>Practices who bought again: {read.totals.practicesBoughtAgain}</p>
		{#if read.practices.some((practice) => practice.forTesting)}
			<p>A Practice for testing is listed but left out of the Total and of this count.</p>
		{/if}
	{/if}
{/if}

<style>
	.picker {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}

	label {
		flex-basis: 100%;
		font-weight: var(--font-weight-semibold);
	}
</style>
