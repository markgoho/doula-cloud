<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { apiErrorMessage } from '#lib/apiErrorMessage.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import VoidClaim from './VoidClaim.svelte';
	import type { ClaimDraft } from '../claim.js';

	interface Properties {
		claim: ClaimDraft;
		claimPath: string;
		onChange: (claim: ClaimDraft) => void;
	}

	let { claim, claimPath, onChange }: Properties = $props();

	let isWorking = $state(false);
	let refusal = $state('');

	const standing = $derived(claim.claimStatus);
	const action = $derived(standing.action);
	const isButton = $derived(action?.code === 'check_status' || action?.code === 'refile' || action?.code === 'correct');

	const standingFacts = $derived.by<RecordFact[]>(() => {
		const facts: RecordFact[] = [];
		if (standing.since) {
			facts.push({ label: 'Since', icon: 'calendar-blank', value: `Since ${standing.since}` });
		}
		if (standing.deadline) {
			facts.push({ label: standing.deadline.label, icon: 'clock', value: `${standing.deadline.label}: ${formatCalendarDay(standing.deadline.date)}` });
		}
		if (standing.correctionsLeft !== undefined) {
			facts.push({
				label: 'Corrections left',
				icon: 'pencil-simple',
				value: `${standing.correctionsLeft} ${standing.correctionsLeft === 1 ? 'correction' : 'corrections'} left`
			});
		}
		return facts;
	});

	function stepFor(code: string): 'check-status' | 'refile' | 'correct' {
		if (code === 'refile') return 'refile';
		return code === 'correct' ? 'correct' : 'check-status';
	}

	async function act(step: 'check-status' | 'refile' | 'correct') {
		refusal = '';
		isWorking = true;
		const response = await apiFetchWithSession(`${claimPath}/${step}`, { method: 'POST' });
		isWorking = false;
		if (!response.ok) {
			refusal = await apiErrorMessage(response);
			return;
		}
		onChange((await response.json()) as ClaimDraft);
	}
</script>

<section class="standing" aria-labelledby="claim-standing"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading level={2} variant="section" id="claim-standing" text={standing.label} />
	{#if standing.reason}
		<Text text={standing.reason} />
	{/if}
	{#if standingFacts.length > 0}
		<RecordFacts facts={standingFacts} isPacked />
	{/if}
	{#if action}
		{#if isButton}
			<div>
				<Button
					label={action.text}
					variant={action.code === 'refile' ? 'secondary' : 'primary'}
					loading={isWorking}
					onClick={() => act(stepFor(action.code))}
				/>
			</div>
		{:else if action.code !== 'send'}
			<Text text={action.text} />
		{/if}
	{/if}
	{#if standing.canVoid}
		<VoidClaim {claimPath} {onChange} />
	{/if}
	{#if refusal}
		<Notice variant="error" message={refusal} />
	{/if}
</section>

<style>
	@layer components {
		.standing {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}
	}
</style>
