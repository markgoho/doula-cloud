<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { trackRecordOrigin } from '#lib/listOrigin.svelte.js';
	import { Streamed } from '#lib/streamedRead.svelte.js';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { knownName } from '#lib/recordNames.svelte.js';
	import { sectionOfHash } from './sectionAddress.js';
	import FailedRead from '../../FailedRead.svelte';
	import EngagementScreen from './EngagementScreen.svelte';
	import WorkEnded from './WorkEnded.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();
	const engagement = new Streamed(() => data.read);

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

	// The section list while the Engagement loads (#3022). Its real order follows
	// the care phase and waits on that read, so the frame holds one bar for each
	// line the reader will have, with no name guessed: ten lines, and Offers is
	// an Owner's or an Admin's (#2258). Doula fees stands once the Engagement read
	// says there is a fee (#2492), which this frame drawn before it cannot know.
	const sectionIds = ['on-call', 'birth-outcome', 'birth-plan', 'visits', 'messages', 'care-plan', 'contract', 'invoices', 'offers', 'doula-fees', 'activity', 'details'];
	const pendingLines = $derived(isOwnerOrAdmin(data.session) ? 11 : 10);
	const picked = $derived(sectionOfHash(page.url.hash, sectionIds));
</script>

<!-- The header's moves while the record loads (#2258, #2755): the link that
     waits on nothing, and the call link's box held, unseen, until the Client read. -->
{#snippet moves()}
	<ul class="moves">
		<li><Link href="#messages" label="Message the Client" variant="outline" icon="chat-circle" /></li>
		<li class="reserved" aria-hidden="true"><Link href="#messages" label="(585) 555-0142" variant="outline" /></li>
	</ul>
{/snippet}

{#if engagement.refusal?.code === 'ATTACHMENT_ENDED' && engagement.refusal.message}
	<WorkEnded message={engagement.refusal.message} />
{:else if engagement.failure}
	<FailedRead kind={engagement.failure} />
{:else if engagement.value}
	<EngagementScreen data={{ ...data, ...engagement.value }} {outcome} />
{:else}
	<RecordDetail
		title={knownName(page.params.engagementId!) ?? ''}
		pendingUnderTitle="Given's Client record"
		pendingFactLines={2}
		pendingFacts={[
			{ label: 'Care', words: 'Active', act: 'End care' },
			{ label: 'Pregnancy', before: ['37 weeks', 'On call since Dec 11'], words: 'Due Jan 1, 2027', act: 'Change', isWide: true, hasTrack: true },
			{ label: 'Doulas', words: 'Given Family, Given Family', act: 'Change', isActBelow: true }
		]}
		loadingActions={moves}
		sections={[]}
		sectionList={{ picked, first: 'on-call', backLabel: '', pendingLines }}
		read={{ status: 'loading', label: 'Loading the work' }}
	/>
{/if}

<style>
	.moves {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	@container (max-inline-size: 30rem) {
		.moves :global(a.outline) {
			--link-inset-start: var(--space-3);
			--link-inset-end: var(--space-3);
		}
	}

	.reserved {
		visibility: hidden;
	}
</style>
