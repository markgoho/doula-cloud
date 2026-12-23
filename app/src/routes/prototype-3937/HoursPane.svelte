<script lang="ts">
	// PROTOTYPE (#3937): hours bought, used and left on one Engagement.
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import Field from '../prototype-shared/Field.svelte';
	import HourCards, { type Bucket } from './HourCards.svelte';
	import VisitRows from './VisitRows.svelte';
	import { amountOf, cents, hourWord, money, type CareVisit, type Walk } from './walk.svelte.js';

	interface Properties {
		walk: Walk;
		visits: readonly CareVisit[];
		buckets: readonly Bucket[];
		boughtWord?: string;
		hasKinds: boolean;
		opensAdding?: boolean;
		canAdd?: boolean;
		/**
		Care has ended: what each unused hour was sold for is said, and nothing is done about it.
		*/
		unusedCents?: number;
	}
	let { walk, visits, buckets, boughtWord, hasKinds, opensAdding = false, canAdd = true, unusedCents }: Properties = $props();

	// The step is drawn afresh each time it is reached, so what it opens with is read once.
	// svelte-ignore state_referenced_locally
	let isAdding = $state(opensAdding);
	let isWaiting = $state(false);
	let minutes = $state('');
	let minutesError = $state<string>();

	const counted = $derived(visits.filter((visit) => visit.minutes !== undefined));
	const missing = $derived(visits.filter((visit) => visit.minutes === undefined));
	const doulas = $derived(
		[...new Set(counted.map((visit) => visit.doula))].map((name) => ({
			label: name,
			value: hourWord(amountOf(counted.filter((visit) => visit.doula === name).reduce((sum, visit) => sum + visit.minutes!, 0)))
		}))
	);
	const isEnded = $derived(unusedCents !== undefined);

	function record(event: SubmitEvent) {
		event.preventDefault();
		const typed = Number(minutes);
		minutesError = Number.isSafeInteger(typed) && typed >= 1 && typed <= 4320 ? undefined : 'Enter the minutes as a whole number from 1 to 4320';
		if (!minutesError) walk.recorded = typed;
	}

	function send(event: SubmitEvent) {
		event.preventDefault();
		isAdding = false;
		isWaiting = true;
	}
</script>

{#snippet recordLength()}
	<!-- stacked-form:ignore: one field and its Save on one line. -->
	<form class="length" onsubmit={record} novalidate>
		<Field label="How long it lasted" kind="number" width={4} suffix="minutes" value={minutes} error={minutesError} onInput={(value) => (minutes = value)} />
		<Button label="Save" type="submit" />
	</form>
{/snippet}

{#snippet withdraw()}
	<Button label="Withdraw" variant="secondary" size="sm" onClick={() => (isWaiting = false)} />
{/snippet}

<stack-l space="var(--space-6)">
	{#if isWaiting}
		<StatusCardList>
			<StatusCard hue="warning" icon="clock-counter-clockwise" status="Waiting for Camille Boyd" day="sent Dec 23" title={walk.addedWords} figure={money(walk.addedCents)} foot={withdraw} />
		</StatusCardList>
	{/if}

	{#each missing as visit (visit.id)}
		<StatusCardList>
			<StatusCard hue="warning" icon="clock" status="No length recorded" title={visit.when} foot={recordLength}>
				<span>{visit.doula}</span>
				{#if visit.planned}<span>{visit.planned}</span>{/if}
			</StatusCard>
		</StatusCardList>
	{/each}

	{#if isEnded}
		<RecordFacts
			arrangement="card"
			facts={[
				...buckets.map((bucket) => ({ label: `${bucket.label} unused`, icon: 'clock' as const, value: `${bucket.label}: ${amountOf(bucket.bought * 60 - bucket.usedMinutes)} unused of ${bucket.bought}` })),
				{ label: 'Worth', icon: 'coins', value: `Unused hours worth ${money(unusedCents!)}` },
				{ label: 'Paid', icon: 'receipt', value: `Paid ${money(walk.hourPriceCents + walk.addedCents)}`, href: '#invoices' },
				{ label: 'Refunded', icon: 'hand-coins', value: 'No Refund' }
			]}
		/>
	{:else}
		<stack-l space="var(--space-4)">
			<HourCards {buckets} {boughtWord} />
			{#if canAdd && !isWaiting}
				<div><Button label="Add hours" icon="plus" variant="secondary" onClick={() => (isAdding = true)} /></div>
			{/if}
		</stack-l>
	{/if}

	<stack-l space="var(--space-3)">
		<Heading level={3} text="By Doula" />
		<div class="doulas"><SummaryList rows={doulas} isCompact /></div>
	</stack-l>

	<stack-l space="var(--space-4)">
		<Heading level={3} text="Visits that used hours" />
		<VisitRows visits={counted} {hasKinds} />
	</stack-l>
</stack-l>

<Drawer bind:open={isAdding} heading="Add hours" description="Camille Boyd">
	{#if isAdding}
		<StackedForm onSubmit={send}>
			<FieldRow>
				<Field label={walk.hasNight ? 'Day hours' : 'Hours'} hint="{money(cents(walk.rates.hourly))} each" kind="number" width={4} value={walk.addDay} onInput={(value) => (walk.addDay = value)} />
				{#if walk.hasNight}
					<Field label="Night hours" hint="{money(cents(walk.rates.night))} each" kind="number" width={4} value={walk.addNight} onInput={(value) => (walk.addNight = value)} />
				{/if}
			</FieldRow>
			<SummaryList
				rows={[
					{ label: 'Contract price now', value: money(walk.hourPriceCents) },
					{ label: 'These hours', value: money(walk.addedCents) },
					{ label: 'New Contract price', value: money(walk.hourPriceCents + walk.addedCents) }
				]}
				isCompact
			/>
			<FormActions>
				<Button label="Send to Camille" type="submit" />
				<Button label="Cancel" variant="secondary" onClick={() => (isAdding = false)} />
			</FormActions>
		</StackedForm>
	{/if}
</Drawer>

<style>
	.length {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-3);
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.doulas {
		max-inline-size: 24rem;
	}
</style>
