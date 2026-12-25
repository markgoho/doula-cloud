<script lang="ts">
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import type { EngagementSummary } from '#lib/engagementDetail.js';
	import { Streamed } from '#lib/streamedRead.svelte.js';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import FailedRead from '../../../FailedRead.svelte';
	import WorkEnded from '../WorkEnded.svelte';
	import HandoffScreen from './HandoffScreen.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const engagementHref = $derived(
		resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId: page.params.practiceId!, engagementId: page.params.engagementId! })
	);
	// What the record read is this page's own read too, so a press on Handoff there draws at once (#4762).
	const engagement = new Streamed<EngagementSummary>(() => data.read, {
		hold: 'handoff-engagement',
		holdSearch: [],
		startsFrom: () => `engagement ${engagementHref}?`
	});
</script>

{#if engagement.refusal?.code === 'ATTACHMENT_ENDED' && engagement.refusal.message}
	<WorkEnded message={engagement.refusal.message} />
{:else if engagement.failure}
	<FailedRead kind={engagement.failure} />
{:else if engagement.value}
	{#key page.params.engagementId}
		<HandoffScreen data={{ ...engagement.value, session: data.session }} />
	{/key}
{:else}
	<DocumentPage title="Handoff" backHref={engagementHref} read={{ status: 'loading', label: 'Loading the handoff' }} content={nothing} />
{/if}

{#snippet nothing()}{/snippet}
