<script lang="ts">
	import { apiFetchWithSession } from '#lib/api.js';
	import { loadEngagementOnCall, type EngagementOnCall } from '#lib/onCall.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { onCallClockOf } from '#lib/onCallClock.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import OnCallGap from './engagements/[engagementId]/OnCallGap.svelte';
	import { gapCover } from '#lib/onCallGap.js';
	import type { PracticeSession } from './+layout.js';

	/*
	 * A birth nobody holds, as the Overview's panel draws it: the same gap in
	 * cover and the same rows of Doulas the record leads with, read for this
	 * birth, with when it is said once beside them.
	 */
	interface Properties {
		session: PracticeSession;
		practiceId: string;
		engagementId: string;
		clientName: string;
		dueDate?: string;
		description?: string;
		onDone: (message: string) => void | Promise<void>;
	}

	let { session, practiceId, engagementId, clientName, dueDate, description, onDone }: Properties = $props();

	const now = new Date();
	const read = new PageRead<EngagementOnCall>();
	const onCall = $derived(read.value);
	const isFailed = $derived(read.state.status === 'failed');

	$effect(() => {
		void read.load(
			() => loadEngagementOnCall(apiFetchWithSession, practiceId, engagementId),
			"We couldn't load who is on call. Reload the page to try again.",
			`cover ${practiceId} ${engagementId}`
		);
	});

	const cover = $derived(onCall ? gapCover(onCall, onCallClockOf(session), now) : undefined);
</script>

{#if isFailed}
	<Notice variant="error" message="We couldn't load who is on call. Reload the page to try again." />
{:else if !onCall}
	<Skeleton variant="row" lines={2} label="Loading who is on call" />
{:else if cover}
	<RecordFacts facts={[{ label: 'When', icon: 'phone-x', value: cover.when, tone: 'attention' }]} />
	<OnCallGap
		session={session as never}
		reference={{ practiceId, engagementId }}
		{clientName}
		{dueDate}
		description={description ?? ''}
		{onCall}
		{cover}
		{now}
		{onDone}
	/>
{/if}
