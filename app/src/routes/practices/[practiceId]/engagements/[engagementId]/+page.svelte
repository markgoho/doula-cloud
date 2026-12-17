<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { trackRecordOrigin } from '#lib/listOrigin.svelte.js';
	import { Streamed } from '#lib/streamedRead.svelte.js';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { knownName } from '#lib/recordNames.svelte.js';
	import { sectionOfHash } from './sectionAddress.js';
	import FailedRead from '../../FailedRead.svelte';
	import EngagementScreen from './EngagementScreen.svelte';
	import WorkEnded from './WorkEnded.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
	const engagement = new Streamed(() => data.read, { hold: 'engagement', holdSearch: [] });

	// What the save that led here did, if one did (#1710). Taken while the
	// navigation runs, which ends before the read lands.
	const outcome = takeOutcome(page.url);

	// #2864: the list the page was opened from, for the top bar to mark.
	trackRecordOrigin(
		() => ({
			schedule: resolve('/practices/[practiceId]/schedule', { practiceId: page.params.practiceId! }),
			invoices: resolve('/practices/[practiceId]/invoices', { practiceId: page.params.practiceId! }),
			'on-call': resolve('/practices/[practiceId]/on-call', { practiceId: page.params.practiceId! }),
			contracts: resolve('/practices/[practiceId]/contracts', { practiceId: page.params.practiceId! })
		}),
		() => page.url.pathname
	);

	// The page while the Engagement loads: its card holds nine bars, and its main column the headings every record has.
	const sectionIds = ['on-call', 'birth-outcome', 'birth-plan', 'visits', 'messages', 'care-plan', 'contract', 'invoices', 'offers', 'doula-fees', 'activity', 'details'];
	const picked = $derived(sectionOfHash(page.url.hash, sectionIds));
</script>

{#snippet message()}
	<Link href="#messages" label="Message" ariaLabel="Message the Client" variant="outline" icon="chat-circle" />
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
		title={knownName(page.params.engagementId!) ?? ''}
		pendingUnderTitle="37 weeks, due Jan 1"
		pendingUnderTitleAct="Change"
		statusLine={loadingCard}
		loadingActions={message}
		sections={[]}
		recordPage={{ picked, card: loadingCard, cardLabel: 'Facts', backLabel: '', pendingFacts: 9, pendingHome: ['Messages', 'On call', 'Activity'] }}
		read={{ status: 'loading', label: 'Loading the work' }}
	/>
{/if}
