<script lang="ts">
	/*
	 * One Consultation Request at its own address (#3177, #3604), drawn as
	 * the Overview's panel draws it: the name with when it arrived, the two
	 * acts beside it while it waits, then how to reach the person and what
	 * they wrote. A decided request keeps its page, because "who added it,
	 * and when" is answered here.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { loadConsultationRequest, type ConsultationRequestDetail } from '#lib/consultationRequest.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import ConsultationRequestActs from '../ConsultationRequestActs.svelte';
	import ConsultationRequestBody from '../ConsultationRequestBody.svelte';
	import DismissRequestDrawer from '../DismissRequestDrawer.svelte';
	import { requestBadge, requestHeading, requestLine } from '../requestView.js';

	const detailRead = new PageRead<ConsultationRequestDetail>();
	const detail = $derived(detailRead.value);
	const practiceId = $derived(page.params.practiceId!);
	const timeZone = $derived(practiceTimeZone());
	const now = new Date();
	let isDismissing = $state(false);
	const badge = $derived(detail ? requestBadge(detail) : undefined);

	onMount(async () => {
		await detailRead.load(
			() => loadConsultationRequest(apiFetchWithSession, practiceId, page.params.requestId!),
			"We couldn't load the consultation request."
		);
	});

	async function replyChanged() {
		await detailRead.refresh(
			() => loadConsultationRequest(apiFetchWithSession, practiceId, page.params.requestId!),
			"We couldn't load the consultation request."
		);
	}

	async function dismissed() {
		await gotoWithOutcome(resolve('/practices/[practiceId]/consultation-requests', { practiceId }), 'Request dismissed');
	}
</script>

{#snippet underTitle()}
	<p class="line">
		<span>{requestLine(detail!, timeZone, now)}</span>
		{#if badge}<Badge label={badge.label} variant={badge.variant} icon={badge.icon} />{/if}
	</p>
{/snippet}

{#snippet actions()}
	<ConsultationRequestActs {practiceId} request={detail!} onDismiss={() => (isDismissing = true)} onReplyChanged={replyChanged} />
{/snippet}

{#snippet summary()}
	<ConsultationRequestBody {practiceId} request={detail!} {timeZone} {now} />
	{#if detail!.state === 'waiting'}
		<DismissRequestDrawer bind:open={isDismissing} {practiceId} request={detail!} onDismissed={dismissed} />
	{/if}
{/snippet}

<RecordDetail
	title={detail ? requestHeading(detail) : ''}
	tabTitle="Consultation request"
	underTitle={detail ? underTitle : undefined}
	actions={detail?.state === 'waiting' ? actions : undefined}
	summary={detail ? summary : undefined}
	sections={[]}
	read={detailRead.frame('Loading the consultation request')}
/>

<style>
	@layer components {
		.line {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
			margin: 0;
			color: var(--color-on-surface-muted);
		}
	}
</style>
