<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '#lib/components/atoms/Button.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { formatSavedAt } from '#lib/dates.js';
	import type { UnsentWrite } from '#lib/unsentWrites.svelte.js';
	import { kindWords, valueWords, writtenWords } from './notSentWords.js';

	interface Properties {
		write: UnsentWrite;
		clientName: string | undefined;
		/**
		 * Which Visit a change is to, by its own day; undefined where it is not read.
		 */
		visitDay: string | undefined;
		timeZone: string;
		onSend: () => Promise<void>;
		onKeepTheirs: () => Promise<void>;
		onDelete: () => void;
	}

	let { write, clientName, visitDay, timeZone, onSend, onKeepTheirs, onDelete }: Properties = $props();

	const { problem } = $derived(write);
	const kind = $derived(kindWords(write));
	const status = $derived.by(() => {
		if (problem === undefined) return 'Not sent yet';
		if (problem.kind === 'changed') return 'This changed while you were offline';
		return problem.kind === 'maybe' ? 'May have been sent already' : 'Not saved';
	});
	const rows = $derived([
		...(visitDay ? [{ label: 'Visit', value: visitDay }] : []),
		{ label: problem?.kind === 'changed' ? 'Yours' : kind, value: writtenWords(write, timeZone) },
		...(problem?.kind === 'changed' ? [{ label: 'On the record now', value: valueWords(write, problem.now, timeZone) }] : []),
		{ label: 'Written', value: formatSavedAt(Date.parse(write.at), timeZone) }
	]);
	const about = $derived(`${kind}${clientName ? `, ${clientName}` : ''}`);
</script>

<StatusCard
	hue={problem ? 'warning' : 'neutral'}
	icon={problem ? 'warning-circle' : 'clock'}
	{status}
	title={clientName ?? 'A Client'}
	href={resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId: write.practiceId, engagementId: write.engagementId })}
	foot={actions}
>
	{#if problem?.kind === 'refused'}
		<p class="words">{problem.words}</p>
	{:else if problem?.kind === 'changed'}
		<p class="words">{kind}</p>
	{/if}
	<SummaryList {rows} isStacked />
</StatusCard>

{#snippet actions()}
	<cluster-l space="var(--space-3)">
		{#if problem?.kind === 'changed'}
			<Button label="Save yours" ariaLabel="Save yours: {about}" variant="secondary" onClick={onSend} />
			<Button label="Keep what is there" ariaLabel="Keep what is there: {about}" variant="secondary" onClick={onKeepTheirs} />
		{:else}
			{#if problem}
				{@const label = problem.kind === 'refused' && problem.canAllow ? 'Save anyway' : 'Send again'}
				<Button {label} ariaLabel="{label}: {about}" variant="secondary" onClick={onSend} />
			{/if}
			<Button label="Delete" ariaLabel="Delete: {about}" variant="secondary" onClick={onDelete} />
		{/if}
	</cluster-l>
{/snippet}

<style>
	.words {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
