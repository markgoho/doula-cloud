<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { Streamed } from '#lib/streamedRead.svelte.js';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { hasDoulaChoice } from '#lib/roles.js';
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

	// The page while the Engagement loads: its card holds nine bars, and its main column the headings every record has.
	const sectionIds = ['on-call', 'birth-outcome', 'birth-plan', 'visits', 'messages', 'care-plan', 'contract', 'invoices', 'offers', 'doula-fees', 'activity', 'kind-of-care'];
	const picked = $derived(sectionOfHash(page.url.hash, sectionIds));
</script>

{#snippet message()}
	<Link href="#messages" label="Message" ariaLabel="Message the Client" variant="outline" icon="chat-circle" />
	<Link href={resolve('/practices/[practiceId]/engagements/[engagementId]/handoff', { practiceId: page.params.practiceId!, engagementId: page.params.engagementId! })} label="Handoff" variant="outline" icon="handshake" />
	<Link href="#messages" label="Client record" variant="outline" icon="identification-card" />
	<span class="reserved" aria-hidden="true"><Link href="#messages" label="(585) 555-0142" variant="outline" icon="phone-call" /></span><!-- contact:ignore -- a hidden placeholder that holds the number's width -->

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
		pendingUnderTitleAct="Edit"
		statusLine={loadingCard}
		loadingActions={message}
		sections={[]}
		recordPage={{ picked, panels: [], backLabel: '', pendingPanels: hasDoulaChoice(data.session) ? 3 : 2, pendingHome: ['Messages', 'On call', 'Activity'] }}
		read={{ status: 'loading', label: 'Loading the work' }}
	/>
{/if}

<style>
	.reserved {
		visibility: hidden;
	}
</style>
