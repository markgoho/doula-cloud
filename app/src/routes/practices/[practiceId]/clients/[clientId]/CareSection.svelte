<script lang="ts">
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import type { ClientDetail, EngagementRequestSummary } from '#lib/clientDetail.js';
	import { formatInstant } from '#lib/dates.js';
	import { kindLabel, withdrawRequest } from '#lib/engagementRequest.js';
	import { rememberRecordNames } from '#lib/recordNames.svelte.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import {
		cardRows,
		careStateLine,
		orderedCare,
		pieceStrip,
		requestRows,
		type CardRow
	} from './clientSections.js';

	interface Properties {
		detail: ClientDetail;
		name: string;
		fullName: string;
		zone: string;
		practiceId: string;
		staffId: string;
		canDecide: boolean;
		canStartWork: boolean;
		showDoula: boolean;
		newWorkHref: string;
		onWithdrawn: () => void;
	}

	let { detail, name, fullName, zone, practiceId, staffId, canDecide, canStartWork, showDoula, newWorkHref, onWithdrawn }: Properties =
		$props();

	const waiting = $derived(detail.requests?.waiting ?? []);
	const refused = $derived(detail.requests?.refused ?? []);
	const pieces = $derived(orderedCare(detail.engagements));
	$effect(() => {
		rememberRecordNames(pieces.map((piece) => ({ engagementId: piece.engagementId, name: fullName })));
	});
	const stateLine = $derived(careStateLine(detail.engagements));
	const stripeLine = $derived(
		detail.erasedAt && detail.stripeRedactionEligibleAt
			? `Payment records at Stripe can be erased from ${formatInstant(detail.stripeRedactionEligibleAt, zone)}.`
			: undefined
	);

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
		} catch {
			failed = { ...failed, [request.requestId]: `We could not withdraw the ${kindLabel(request.kind).toLowerCase()} request. Try again.` };
		} finally {
			busyId = '';
		}
	}

	const isEmpty = $derived(pieces.length === 0 && waiting.length === 0 && refused.length === 0 && slots.length === 0);
</script>

{#snippet rowValue(row: CardRow)}
	{row.value}
	{#if row.badge}<Badge label={row.badge.label} variant={row.badge.variant} />{/if}
{/snippet}

{#snippet rows(list: CardRow[])}
	<SummaryList rows={list} width="column" isCompact>
		{#snippet value(row)}{@render rowValue(row as CardRow)}{/snippet}
	</SummaryList>
{/snippet}

{#if stateLine}
	<Text text={stateLine} />
{/if}
{#if stripeLine}
	<Text text={stripeLine} />
{/if}

{#if isEmpty}
	<EmptyState
		message={canStartWork ? `No care yet. Start new work with ${name} when the Practice takes it on.` : 'No care yet.'}
		action={canStartWork ? { label: 'Start new work', href: newWorkHref } : undefined}
	/>
{:else}
	<StatusCardList>
		{#each slots as slot (slot.id)}
			{#if slot.request}
				{@const request = slot.request}
				<StatusCard
					hue="info"
					icon="hand-heart"
					status="Waiting for approval"
					title={kindLabel(request.kind)}
				>
					{@render rows(requestRows(request, zone, staffId))}
					{#snippet foot()}
						{#if request.requestedBy === staffId}
							<Button
								label="Withdraw the {kindLabel(request.kind).toLowerCase()} request"
								variant="secondary"
								size="sm"
								loading={busyId === request.requestId}
								onClick={() => withdraw(request)}
							/>
						{/if}
						{#if canDecide}
							<Link
								href={resolve('/practices/[practiceId]/engagement-requests/[requestId]', {
									practiceId,
									requestId: request.requestId
								})}
								label="Approve or refuse"
								ariaLabel="Approve or refuse the {kindLabel(request.kind).toLowerCase()} request"
							/>
						{/if}
						{#if failed[request.requestId]}
							<Notice variant="error" message={failed[request.requestId]!} />
						{/if}
					{/snippet}
				</StatusCard>
			{:else}
				<li><Notice variant="status" message="{withdrawn[slot.id]?.kind} request withdrawn." isFocusedOnAppear /></li>
			{/if}
		{/each}
		{#each refused as request (request.requestId)}
			<StatusCard
				hue="neutral"
				icon="x"
				status="Refused"
				day={request.decidedAt ? formatInstant(request.decidedAt, zone) : undefined}
				title={kindLabel(request.kind)}
			>
				{@render rows(requestRows(request, zone, staffId))}
			</StatusCard>
		{/each}
		{#each pieces as piece (piece.engagementId)}
			{@const strip = pieceStrip(piece, zone)}
			<StatusCard
				hue={strip.hue}
				icon={strip.icon}
				status={strip.status}
				day={strip.day}
				title={kindLabel(piece.kind)}
				href={resolve('/practices/[practiceId]/engagements/[engagementId]', {
					practiceId,
					engagementId: piece.engagementId
				})}
			>
				{@render rows(cardRows(piece, zone, { showDoula }))}
			</StatusCard>
		{/each}
	</StatusCardList>
{/if}
