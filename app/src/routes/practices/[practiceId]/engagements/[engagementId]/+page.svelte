<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { Streamed } from '#lib/streamedRead.svelte.js';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { knownName } from '#lib/recordNames.svelte.js';
	import { PANE_IDS, sectionId, sectionOfHash } from './sectionAddress.js';
	import { TAB_HEADINGS } from '#lib/clientPageTabs.js';
	import FailedRead from '../../FailedRead.svelte';
	import EngagementScreen from './EngagementScreen.svelte';
	import WorkEnded from './WorkEnded.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
	const engagement = new Streamed(() => data.read, { hold: 'engagement', holdSearch: [] });

	// What the save that led here did, if one did (#1710). Taken while the
	// navigation runs, which ends before the read lands.
	const outcome = takeOutcome(page.url);

	// The page while the Engagement loads: its tabs, and the headings every Client's Summary has.
	const picked = $derived(sectionOfHash(page.url.hash, PANE_IDS));
</script>

{#snippet call()}
	<span class="reserved" aria-hidden="true"><Link href="#details" label="(585) 555-0142" variant="outline" icon="phone-call" /></span><!-- contact:ignore -- a hidden placeholder that holds the number's width -->
{/snippet}

{#snippet loadingCard()}{/snippet}

{#if engagement.refusal?.code === 'ATTACHMENT_ENDED' && engagement.refusal.message}
	<WorkEnded message={engagement.refusal.message} />
{:else if engagement.failure}
	<FailedRead kind={engagement.failure} />
{:else if engagement.value}
	{#key page.params.engagementId}
		<EngagementScreen data={{ ...data, ...engagement.value }} {outcome} />
	{/key}
{:else}
	<RecordDetail
		backHref={resolve('/practices/[practiceId]/clients', { practiceId: page.params.practiceId! })}
		backLabel="All Clients"
		title={knownName(page.params.engagementId!) ?? ''}
		pendingUnderTitle="37 weeks, due Jan 1"
		pendingUnderTitleAct="Edit"
		statusLine={loadingCard}
		loadingActions={call}
		sections={[]}
		recordPage={{
			picked,
			firstTab: 'Summary',
			tabs: TAB_HEADINGS.map((heading) => ({ id: sectionId(heading), label: heading })),
			backLabel: '',
			pendingHome: ['On call', 'Details']
		}}
		read={{ status: 'loading', label: 'Loading the care' }}
	/>
{/if}

<style>
	.reserved {
		visibility: hidden;
	}
</style>
