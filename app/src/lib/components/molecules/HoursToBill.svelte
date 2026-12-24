<script lang="ts">
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { hoursKindLabel, lengthWords } from '#lib/hours.js';
	import { formatAmount } from '#lib/invoice.js';
	import { coveredWords, hasHoursToBill, workedWords, type HoursTotal, type InvoiceHours } from '#lib/invoiceHours.js';
	import InvoiceVisits from './InvoiceVisits.svelte';
	import StatusCard from './StatusCard.svelte';
	import StatusCardList from './StatusCardList.svelte';
	import SummaryList from './SummaryList.svelte';

	/*
	 * What an Invoice filled in from the hours worked would bill (#4285): the
	 * Visits with no length first, since each may still add hours, then what
	 * the hours come to and the Visits they were worked on.
	 */
	interface Properties {
		hours: InvoiceHours;
		timeZone: string;
	}

	let { hours, timeZone }: Properties = $props();

	const isHeld = $derived(hours.hoursCents !== undefined && hours.hoursCents > hours.amountCents!);
	const kindLabel = (kind: HoursTotal['kind']) => (kind === 'any' ? 'Hours' : hoursKindLabel(kind));
	const rows = $derived([
		...hours.totals.map((total) => ({
			label: kindLabel(total.kind),
			value: [workedWords(total.minutes, 'any'), total.amountCents !== undefined && formatAmount(total.amountCents)].filter(Boolean).join(', ')
		})),
		...hours.totals
			.filter((total) => total.overMinutes > 0)
			.map((total) => ({
				label: total.kind === 'any' ? 'Over the Contract, not billed' : `${hoursKindLabel(total.kind)} over the Contract, not billed`,
				value: lengthWords(total.overMinutes)
			})),
		...(isHeld
			? [
					{ label: 'Hours come to', value: formatAmount(hours.hoursCents!) },
					{ label: 'Left to bill', value: formatAmount(hours.unbilledCents!) }
				]
			: [])
	]);
</script>

{#if hours.missing.length > 0}
	<StatusCardList>
		{#each hours.missing as visit (visit.visitId)}
			<StatusCard hue="warning" icon="clock" status="No length recorded" title={formatCalendarDayNear(visit.day, timeZone)}>
				<span>{visit.doulaName}</span>
				<div><Link href="#hours" label="Record the length" /></div>
			</StatusCard>
		{/each}
	</StatusCardList>
{/if}

<div role="status">
	<Heading level={4} text={hasHoursToBill(hours) ? coveredWords(hours.visits) : 'No hours to bill'} />
</div>
{#if rows.length > 0}
	<SummaryList {rows} isCompact />
{/if}
{#if hours.visits.length > 0}
	<InvoiceVisits visits={hours.visits} {timeZone} />
{/if}
