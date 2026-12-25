<script lang="ts">
	import { connectionOr } from '#lib/formErrors.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import type { ClientDetail, EngagementRequestSummary } from '#lib/clientDetail.js';
	import { formatInstantThisYear } from '#lib/dates.js';
	import { kindLabel, withdrawRequest } from '#lib/engagementRequest.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import CareCard from './CareCard.svelte';
	import { careCard, currentCare, owedInAll, pastCare, pastLine, requestRows, type CardRow } from './clientSections.js';

	interface Properties {
		detail: ClientDetail;
		fullName: string;
		zone: string;
		practiceId: string;
		staffId: string;
		canDecide: boolean;
		isDoulaShown: boolean;
		onWithdrawn: () => void;
	}

	let { detail, fullName, zone, practiceId, staffId, canDecide, isDoulaShown, onWithdrawn }: Properties = $props();

	const waiting = $derived(detail.requests.waiting);
	const refused = $derived(detail.requests.refused);
	const current = $derived(currentCare(detail.engagements));
	const past = $derived(pastCare(detail.engagements));
	const inAll = $derived(owedInAll(detail));
	$effect(() => {
		rememberRecordNames(detail.engagements.map((piece) => ({ engagementId: piece.engagementId, name: fullName })));
	});

	let withdrawn = $state<Record<string, { kind: string; index: number }>>({});
	let busyId = $state('');
	let failed = $state<Record<string, string>>({});

	const slots = $derived.by(() => {
		const gone = new Set(Object.keys(withdrawn));
		const list: { id: string; request?: EngagementRequestSummary }[] = waiting
			.filter((request) => !gone.has(request.requestId))
			.map((request) => ({ id: request.requestId, request }));
		const placed = Object.entries(withdrawn).toSorted((a, b) => a[1].index - b[1].index);
		for (const [id, { index }] of placed) {
			list.splice(index, 0, { id });
		}
		return list;
	});

	async function withdraw(request: EngagementRequestSummary) {
		busyId = request.requestId;
		failed = { ...failed, [request.requestId]: '' };
		try {
			await withdrawRequest(apiFetchWithSession, practiceId, request.requestId);
			withdrawn = { ...withdrawn, [request.requestId]: { kind: kindLabel(request.kind), index: waiting.findIndex((candidate) => candidate.requestId === request.requestId) } };
			onWithdrawn();
		} catch (error) {
			failed = { ...failed, [request.requestId]: connectionOr(error, `We could not withdraw the ${kindLabel(request.kind).toLowerCase()} request. Try again.`) };
		} finally {
			busyId = '';
		}
	}

	const engagementHref = (engagementId: string) => resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId });
	const isEmpty = $derived(current.length === 0 && past.length === 0 && refused.length === 0 && slots.length === 0);
	const cardCount = $derived(current.length + slots.length + refused.length);
</script>

{#snippet rows(list: CardRow[])}
	<dl class="rows">
		{#each list as row (row.label)}
			<div><dt>{row.label}</dt> <dd>{row.value}</dd></div>
		{/each}
	</dl>
{/snippet}

<div class="care">
{#if isEmpty}
	<p class="none">No care yet</p>
{:else}
	{#if inAll.length > 0}
		<div class="in-all"><RecordFacts facts={inAll} isPacked /></div>
	{/if}
	{#if cardCount > 0}
		<ul class="cards" class:many={cardCount > 1}>
			{#each slots as slot (slot.id)}
				{#if slot.request}
					{@const request = slot.request}
					<li>
						<CareCard title={kindLabel(request.kind)} badge={{ label: 'Waiting for approval', variant: 'accent' }} icon="hand-heart">
							{@render rows(requestRows(request, zone, staffId))}
							{#if request.requestedBy === staffId || canDecide}
								<div class="acts">
									{#if canDecide}
										<Link
											href={resolve('/practices/[practiceId]/engagement-requests/[requestId]', {
												practiceId,
												requestId: request.requestId
											})}
											label="Approve or decline"
											variant="outline"
											ariaLabel="Approve or decline the {kindLabel(request.kind).toLowerCase()} request"
										/>
									{/if}
									{#if request.requestedBy === staffId}
										<Button
											label="Withdraw the {kindLabel(request.kind).toLowerCase()} request"
											variant="link"
											loading={busyId === request.requestId}
											onClick={() => withdraw(request)}
										/>
									{/if}
								</div>
							{/if}
							{#if failed[request.requestId]}
								<Notice variant="error" message={failed[request.requestId]!} />
							{/if}
						</CareCard>
					</li>
				{:else}
					<li><Notice variant="status" message="{withdrawn[slot.id]?.kind} request withdrawn." isFocusedOnAppear /></li>
				{/if}
			{/each}
			{#each current as piece (piece.engagementId)}
				{@const card = careCard(piece, zone, { isDoulaShown })}
				{@const href = engagementHref(piece.engagementId)}
				<li>
					<CareCard
						title={card.kind}
						{href}
						badge={{ label: card.status, variant: 'neutral' }}
						line={card.line}
						due={card.due}
						icon={card.icon}
						facts={card.facts}
						doors={card.doors.map((door) => ({ label: door.label, icon: door.icon, href: `${href}#${door.section}` }))}
					/>
				</li>
			{/each}
			{#each refused as request (request.requestId)}
				<li>
					<CareCard
						title={kindLabel(request.kind)}
						badge={{ label: 'Declined', variant: 'neutral' }}
						line={request.decidedAt ? formatInstantThisYear(request.decidedAt, zone) : undefined}
						icon="x"
					>
						{@render rows(requestRows(request, zone, staffId))}
					</CareCard>
				</li>
			{/each}
		</ul>
	{/if}
	{#if past.length > 0}
		<div class="past">
			<Heading level={3} variant="card" text="Past" />
			<ul>
				{#each past as piece (piece.engagementId)}
					{@const line = pastLine(piece, zone, { isDoulaShown })}
					<li>
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a past piece is one target holding its kind, its months and what it owes, which the Link atom's single label cannot draw -->
						<a href={engagementHref(piece.engagementId)}>
							<span class="kind">{kindLabel(piece.kind)}</span>
							<span class="words">{line.words}</span>
							{#if line.owed}<span class="owed" class:overdue={line.owed.tone === 'overdue'}>{line.owed.value}</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
{/if}
</div>

<style>
	@layer components {
		.care {
			container: care / inline-size;
		}

		.care > :global(*) {
			font-size: var(--text-body-size);
		}

		.in-all {
			margin-block-end: var(--space-4);
		}

		.none {
			margin: 0;
			color: var(--color-on-surface-variant);
		}

		ul {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.cards {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-6);
		}

		.cards > li {
			display: grid;
			min-inline-size: 0;
		}

		@container care (min-width: 52rem) {
			.cards.many {
				grid-template-columns: repeat(2, minmax(0, 1fr));
			}
		}

		.rows {
			display: grid;
			gap: var(--space-1);
			margin: 0;
		}

		.rows dt {
			display: inline;
			color: var(--color-on-surface-variant);
		}

		.rows dd {
			display: inline;
			margin: 0;
			overflow-wrap: anywhere;
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-2) var(--space-4);
			align-items: center;
		}

		.past {
			display: grid;
			gap: var(--space-2);
			margin-block-start: var(--space-4);
		}

		.past a {
			display: flex;
			flex-wrap: wrap;
			gap: 0 var(--space-3);
			align-items: baseline;
			inline-size: fit-content;
			max-inline-size: 100%;
			min-block-size: var(--hit-target-min);
			padding-block: var(--space-2);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		.past a:hover .kind,
		.past a:focus-visible .kind {
			text-decoration: underline;
		}

		.past a:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
			border-radius: var(--radius-field);
		}

		.kind {
			font-weight: var(--font-weight-semibold);
		}

		.words {
			color: var(--color-on-surface-variant);
		}

		.owed {
			font-weight: var(--font-weight-medium);
		}

		.owed.overdue {
			color: var(--color-error);
			font-weight: var(--font-weight-semibold);
		}
	}
</style>
