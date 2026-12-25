<script lang="ts">
	/*
	 * One Consultation Request under its name (#3604), the same on the
	 * Overview's panel and on its own page: how to reach the person, pressed
	 * to write or call; what they wrote, in their own words; and, quiet, the
	 * day it is deleted if nobody acts, and, once a Staff member has recorded
	 * a reply, who replied and when. A decided request says who decided
	 * it, when, and what it became, and keeps what it still holds.
	 *
	 * The message is a stranger's text. It is printed as plain text with its
	 * own line breaks and is never linkified or read as markup.
	 */
	import { resolve } from '$app/paths';
	import type { ConsultationRequestDetail } from '#lib/consultationRequest.js';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import { contactFacts } from '#lib/contactFacts.js';
	import { decidedFacts, keptLine, repliedFacts } from './requestView.js';

	interface Properties {
		practiceId: string;
		request: ConsultationRequestDetail;
		timeZone: string;
		now?: Date;
	}

	let { practiceId, request, timeZone, now = new Date() }: Properties = $props();

	const reach = $derived(contactFacts(request));
	const decided = $derived(
		decidedFacts(request, timeZone, now, (clientId) => resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId }))
	);
	const replied = $derived(repliedFacts(request, timeZone, now));
	const kept = $derived(keptLine(request, timeZone, now));
</script>

<stack-l space="var(--space-5)">
	{#if reach.length > 0}<RecordFacts facts={reach} />{/if}
	{#if replied.length > 0}<RecordFacts facts={replied} />{/if}
	{#if decided.length > 0}<RecordFacts facts={decided} />{/if}
	{#if request.message}
		<blockquote class="message">{request.message}</blockquote>
	{:else if request.state === 'waiting'}
		<p class="none">No message</p>
	{/if}
	{#if kept}
		<p class="kept" class:near={kept.isNear}>
			<Icon name="clock" size={20} weight={kept.isNear ? 'fill' : 'regular'} />{kept.words}
		</p>
	{/if}
</stack-l>

<style>
	@layer components {
		/* The sender's words as a message reaches the Practice: a bubble in the
		   other side's tint, as MessageThread draws one. */
		.message {
			justify-self: start;
			max-inline-size: var(--measure);
			margin: 0;
			padding: var(--space-4) var(--space-5);
			border-radius: var(--radius-card);
			border-end-start-radius: var(--radius);
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface);
			line-height: var(--text-body-leading);
			white-space: pre-wrap;
			overflow-wrap: anywhere;
		}

		.none {
			margin: 0;
			color: var(--color-on-surface-muted);
		}

		.kept {
			display: flex;
			align-items: center;
			gap: var(--space-2);
			margin: 0;
			color: var(--color-on-surface-muted);
		}

		.kept.near {
			color: var(--color-warning);
			font-weight: var(--font-weight-semibold);
		}
	}
</style>
