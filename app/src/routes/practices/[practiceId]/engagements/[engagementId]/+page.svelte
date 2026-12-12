<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { trackRecordOrigin } from '#lib/listOrigin.svelte.js';
	import { Streamed } from '#lib/streamedRead.svelte.js';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import { isOwnerOrAdmin } from '#lib/roles.js';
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

<!-- The header's one move while the record loads (#2258, #2755): a link that
     waits on nothing. -->
{#snippet moves()}
	<ul class="moves">
		<li><Link href="#messages" label="Message the Client" variant="outline" /></li>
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
		title=""
		pendingUnderTitle="Given's Client record"
		pendingFacts={[
			{ label: 'Care phase', words: 'Active' },
			{ label: 'Pregnancy', words: '37 weeks    Due Dec 5', isWide: true, hasTrack: true },
			{ label: 'Doulas', words: 'Given Family, Given Family', isGrowing: true }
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
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
