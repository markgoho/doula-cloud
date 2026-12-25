<script lang="ts">
	/*
	 * What the Practice has written about a Client and what the Client was
	 * asked: the notes, the Practice's own questions and the requests that
	 * came before any care.
	 */
	import { resolve } from '$app/paths';
	import { isLive } from '#lib/clientStanding.js';
	import { formatInstant } from '#lib/dates.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import NotesSection from './NotesSection.svelte';
	import QuestionsSection from './QuestionsSection.svelte';
	import type { ClientDetail } from '#lib/clientDetail.js';

	interface Properties {
		detail: ClientDetail;
		clientId: string;
		practiceId: string;
		zone: string;
		staffId: string;
		canAddQuestion: boolean;
		/**
		The care the page is open on, so a changed answer comes back to it.
		*/
		engagementId?: string;
		saved?: { slug: string; message: string };
		onChanged: () => void;
	}

	let { detail, clientId, practiceId, zone, staffId, canAddQuestion, engagementId, saved, onChanged }: Properties = $props();
	const requests = $derived(detail.consultationRequests ?? []);
</script>

<div class="about">
	<div class="about-grid">
		<NotesSection {practiceId} {clientId} {zone} {staffId} canAdd={isLive(detail)} {onChanged} />
		<QuestionsSection
			{detail}
			{practiceId}
			{clientId}
			{engagementId}
			isEditable={detail.can.changeDetails}
			{canAddQuestion}
			{saved}
		/>
	</div>
	{#if requests.length > 0}
		<div class="consultation">
			<Heading level={3} variant="card" text="Consultation requests" />
			<ul>
				{#each requests as request (request.requestId)}
					<li>
						<Link
							href={resolve('/practices/[practiceId]/consultation-requests/[requestId]', { practiceId, requestId: request.requestId })}
							label="Request received {formatInstant(request.receivedAt, zone)}"
						/>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>

<style>
	@layer components {
		.about {
			display: grid;
			gap: var(--space-section);
		}

		.about-grid {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-section) var(--space-12);
		}

		.about-grid > :global(*) {
			/* tokens:ignore -- the least width a column of notes or answers reads at before the two stack. */
			flex: 1 1 22rem;
		}

		.about-grid > :global(:first-child) {
			flex-grow: 1.35;
		}

		.consultation {
			display: grid;
			gap: var(--space-2);
		}

		.consultation ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}
	}
</style>
