<script lang="ts">
	/*
	 * The Visit requests waiting for an answer (#3687, ADR-0079): one orange
	 * card each, on the Schedule and on the Client's page. A card names the
	 * Client (not on that Client's own page), what was asked, the note (its
	 * first lines, the rest one press away), and where the Practice has several
	 * Doulas, who is on the care. "Add a Visit" is offered only to someone
	 * the server lets add one; "Reply" to every reader.
	 */
	import { askedWhen } from '#lib/visitRequest.js';
	import { type StaffVisitRequest } from '#lib/staffVisitRequest.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import StaffName from '#lib/components/molecules/StaffName.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';

	interface Properties {
		requests: readonly StaffVisitRequest[];
		/**
		Where the Practice has several Doulas: the card says who is on the care.
		*/
		hasManyDoulas?: boolean;
		canAdd: boolean;
		/**
		The Client's page for a request, so the name on the Schedule leads to it; left out on that page.
		*/
		recordHref?: (request: StaffVisitRequest) => string;
		onAdd: (request: StaffVisitRequest) => void;
		onReply: (request: StaffVisitRequest) => void;
	}

	let { requests, hasManyDoulas = false, canAdd, recordHref, onAdd, onReply }: Properties = $props();

	const LONG_NOTE = 90;

	function isLong(note: string): boolean {
		return note.length > LONG_NOTE || note.split('\n').length > 2;
	}
</script>

<ul class="cards">
	{#each requests as request (request.id)}
		<li class="card" data-visit-request={request.id}>
			<span class="icon" aria-hidden="true"><Icon name="user" size={24} /></span>
			<div class="body">
				<div class="head">
					{#if recordHref}
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the Client's name as a plain link inside a card tint; Link has no unstyled text variant -->
						<a class="name" href={recordHref(request)}>{request.clientName}</a>
					{/if}
					<span class="when" class:alone={!recordHref}>{askedWhen(request)}</span>
				</div>
				{#if isLong(request.note)}
					<details class="note">
						<summary>
							<span class="preview">{request.note}</span>
							<span class="more">Read more</span>
							<span class="less">Show less</span>
						</summary>
					</details>
				{:else if request.note}
					<p class="note">{request.note}</p>
				{/if}
				{#if hasManyDoulas && request.doulas[0]}
					<span class="doulas">
						{#each request.doulas as doula (doula.staffId)}
							<StaffName staffId={doula.staffId} name={doula.name} />
						{/each}
					</span>
				{/if}
				<div class="actions">
					{#if canAdd}
						<Button label="Add a Visit" ariaLabel={`Add a Visit for ${request.clientName}`} onClick={() => onAdd(request)} />
					{/if}
					<Button label="Reply" ariaLabel={`Reply to ${request.clientName}`} variant="secondary" onClick={() => onReply(request)} />
				</div>
			</div>
		</li>
	{/each}
</ul>

<style>
	@layer components {
		.cards {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-start;
			gap: var(--space-related);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.card {
			display: flex;
			flex: 0 1 30rem;
			gap: var(--space-4);
			min-inline-size: 0;
			max-inline-size: 100%;
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-warning-container);
			color: var(--color-on-surface);
		}

		.icon {
			display: inline-flex;
			flex: none;
			color: var(--color-warning);
		}

		.body {
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
			min-inline-size: 0;
		}

		.head {
			display: flex;
			flex-direction: column;
			color: var(--color-warning);
		}

		.name {
			font-weight: var(--font-weight-semibold);
			overflow-wrap: anywhere;
		}

		a.name {
			text-decoration: none;
			color: var(--color-warning);
			font-weight: var(--font-weight-semibold);
		}

		.when {
			overflow-wrap: anywhere;
		}

		p.note {
			margin: 0;
			overflow-wrap: anywhere;
			white-space: pre-wrap;
		}

		.when.alone {
			font-weight: var(--font-weight-semibold);
		}

		details.note summary {
			cursor: pointer;
			list-style: none;
		}

		details.note summary::-webkit-details-marker {
			display: none;
		}

		.preview {
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 3;
			line-clamp: 3;
			overflow: hidden;
			overflow-wrap: anywhere;
			white-space: pre-wrap;
		}

		details.note[open] .preview {
			display: block;
			-webkit-line-clamp: none;
			line-clamp: none;
		}

		.more,
		.less {
			display: block;
			color: var(--color-warning);
			font-weight: var(--font-weight-semibold);
			text-decoration: underline;
		}

		.less,
		details.note[open] .more {
			display: none;
		}

		details.note[open] .less {
			display: block;
		}

		.doulas {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-3);
			min-inline-size: 0;
		}

		.actions {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-3);
			margin-block-start: var(--space-2);
		}
	}
</style>
