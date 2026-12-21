<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import DataTable from '$ui/organisms/DataTable.svelte';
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
		type PracticeCost,
		type UnitCost
	} from '../unitCost.ts';
	import MonthPicker from './MonthPicker.svelte';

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
	const sourcesOf = (lines: CostLine[]): CostSource[] => lines.filter((line) => line.amountCents !== undefined).map((line) => line.source);

	interface Figure {
		figure: string;
		value: string;
		source: string;
	}

	interface PerFigure extends Figure {
		across: string;
		note?: string;
	}

	interface Entry {
		vendor: string;
		note: string[];
		kind: string;
		amount: string;
		estimate?: string;
		source: string;
	}

	interface PracticeRow {
		practice: string;
		note?: string;
		engagements: number;
		checks: number;
		claims: number;
		eras: number;
		emails: number;
		marginal: string;
		perEngagement: string;
	}

	const figures = (unit: UnitCost): Figure[] => [
		{ figure: 'Engagements', value: String(unit.engagements.creditsSpent), source: 'Measured' },
		{ figure: 'Drew a granted Credit', value: String(unit.engagements.granted), source: 'Measured' },
		{ figure: 'Revenue', value: money(unit.revenueCents), source: 'Measured' }
	];

	const entries = (unit: UnitCost): Entry[] => [
		...unit.lines.map((line) => ({
			vendor: line.vendor,
			note: [
				...(line.enteredBy && line.enteredAt ? [`${line.enteredBy}, ${newYorkDay(line.enteredAt)}`] : []),
				...(line.note ? [line.note] : [])
			],
			kind: kindLabel(line.kind),
			amount: line.amountCents === undefined ? 'Not connected' : money(line.amountCents),
			estimate: line.estimateCents === undefined ? undefined : `Estimated ${money(line.estimateCents)}`,
			source: line.amountCents === undefined ? '' : sourceLabel([line.source])
		})),
		{
			vendor: 'Platform total',
			note: [],
			kind: '',
			amount: money(unit.totals.platformCents),
			source: withoutLabel(unit.lines)
		},
		{ vendor: 'Overhead total', note: [], kind: '', amount: money(unit.totals.overheadCents), source: '' }
	];

	const perFigures = (unit: UnitCost): PerFigure[] => {
		const without = withoutLabel(unit.lines);
		const across = engagements(unit.engagements.creditsSpent);
		return [
			{ figure: 'Revenue', value: perEngagement(unit.perEngagement.revenueCents), across, source: 'Measured' },
			{
				figure: 'Fully loaded',
				value: perEngagement(unit.perEngagement.platformCents),
				note: without,
				across,
				source: sourceLabel(sourcesOf(platform(unit.lines)))
			},
			{
				figure: 'Marginal',
				value: perEngagement(unit.perEngagement.marginalCents),
				across,
				source: sourceLabel(sourcesOf(estimated(unit.lines)))
			},
			{
				figure: 'Overhead',
				value: perEngagement(unit.perEngagement.overheadCents),
				across,
				source: sourceLabel(sourcesOf(overhead(unit.lines)))
			}
		];
	};

	const practiceRows = (unit: UnitCost): PracticeRow[] => {
		const used = practiceTotal(unit.practices);
		return [
			...unit.practices.map((practice: PracticeCost) => ({
				practice: practice.name,
				note: practice.forTesting ? 'For testing' : undefined,
				engagements: practice.creditsSpent,
				checks: practice.eligibilityChecks,
				claims: practice.claimSubmissions,
				eras: practice.eras,
				emails: practice.emailsSent,
				marginal: money(practice.marginalCents),
				perEngagement: perEngagement(practice.marginalPerEngagementCents)
			})),
			{
				practice: 'Total',
				note: 'Not for testing',
				engagements: unit.engagements.creditsSpent,
				checks: used.eligibilityChecks,
				claims: used.claimSubmissions,
				eras: used.eras,
				emails: used.emailsSent,
				marginal: money(unit.totals.marginalCents),
				perEngagement: perEngagement(unit.perEngagement.marginalCents)
			}
		];
	};
</script>

<ErrorSummary errors={check.errors} />

{#if check.state.status === 'failed'}
	<p><Link href={resolve('/costs')} label="Show the last month that has ended" /></p>
{/if}

{#if read}
	<stack-l>
		<MonthPicker action={resolve('/costs')} months={read.months} month={read.month} />

		<Heading level={2} text="Engagements in {monthName(read.month)}" />
		<DataTable
			caption="Engagements in {monthName(read.month)}"
			emptyMessage=""
			columns={[
				{ label: 'Figure', accessor: (row) => row.figure },
				{ label: 'Value', accessor: (row) => row.value, numeric: true },
				{ label: 'Source', accessor: (row) => row.source }
			]}
			rows={figures(read)}
		/>

		<Heading level={2} text="Cost lines in {monthName(read.month)}" />
		<DataTable
			caption="Cost lines in {monthName(read.month)}"
			emptyMessage=""
			columns={[
				{
					label: 'Vendor',
					accessor: (row) => row.vendor,
					content: vendorCell
				},
				{ label: 'Kind', accessor: (row) => row.kind },
				{ label: 'Amount', accessor: (row) => row.amount, numeric: true, content: amountCell },
				{ label: 'Source', accessor: (row) => row.source }
			]}
			rows={entries(read)}
		/>
		<p><Link href="{resolve('/costs/lines')}?month={encodeURIComponent(read.month)}" label="Enter a cost line" /></p>

		<Heading level={2} text="Per Engagement in {monthName(read.month)}" />
		<DataTable
			caption="Per Engagement in {monthName(read.month)}"
			emptyMessage=""
			columns={[
				{ label: 'Figure', accessor: (row) => row.figure },
				{ label: 'Value', accessor: (row) => row.value, numeric: true, content: valueCell },
				{ label: 'Across', accessor: (row) => row.across },
				{ label: 'Source', accessor: (row) => row.source }
			]}
			rows={perFigures(read)}
		/>

		<Heading level={2} text="Practices in {monthName(read.month)}" />
		<DataTable
			caption="Practices in {monthName(read.month)}"
			emptyMessage=""
			columns={[
				{ label: 'Practice', accessor: (row) => row.practice, content: practiceCell },
				{ label: 'Engagements', accessor: (row) => String(row.engagements), numeric: true },
				{ label: 'Checks', accessor: (row) => String(row.checks), numeric: true },
				{ label: 'Claims', accessor: (row) => String(row.claims), numeric: true },
				{ label: 'ERAs', accessor: (row) => String(row.eras), numeric: true },
				{ label: 'Emails', accessor: (row) => String(row.emails), numeric: true },
				{ label: 'Marginal, estimated', accessor: (row) => row.marginal, numeric: true },
				{ label: 'Per Engagement, estimated', accessor: (row) => row.perEngagement, numeric: true }
			]}
			rows={practiceRows(read)}
		/>
	</stack-l>
{/if}

{#snippet vendorCell(row: Entry)}
	{row.vendor}
	{#each row.note as line (line)}<small>{line}</small>{/each}
{/snippet}

{#snippet amountCell(row: Entry)}
	{row.amount}
	{#if row.estimate}<small>{row.estimate}</small>{/if}
{/snippet}

{#snippet valueCell(row: PerFigure)}
	{row.value}
	{#if row.note}<small>{row.note}</small>{/if}
{/snippet}

{#snippet practiceCell(row: PracticeRow)}
	{row.practice}
	{#if row.note}<small>{row.note}</small>{/if}
{/snippet}

<style>
	small {
		display: block;
		color: var(--color-on-surface-variant);
	}
</style>
