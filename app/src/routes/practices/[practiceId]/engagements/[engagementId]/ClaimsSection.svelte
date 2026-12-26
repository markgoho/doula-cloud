<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { connectionOr } from '#lib/formErrors.js';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatCalendarDay } from '#lib/dates.js';
	import { lengthWords } from '#lib/hours.js';
	import { formatMoney } from '#lib/money.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import {
		claimBadgeVariant,
		draftClaim,
		loadClaimVisits,
		loadClaims,
		type ClaimSummary,
		type ClaimVisitOption
	} from './claims/claim.js';

	interface Properties {
		practiceId: string;
		engagementId: string;
		read?: PageRead<ClaimSummary[]>;
		/**
		Every Payer this care has had is the Client, so no Visit can go on a Claim.
		*/
		isPrivatePay?: boolean;
	}

	let { practiceId, engagementId, read = new PageRead<ClaimSummary[]>(), isPrivatePay = false }: Properties = $props();

	const claims = $derived(read.value);
	let visits = $state<ClaimVisitOption[]>();
	let isOpenerRefocused = $state(false);
	let isPicking = $state(false);
	let isLoadingVisits = $state(false);
	let isDrafting = $state(false);
	let chosen = $state<string[]>([]);
	let pickError = $state('');
	let error = $state('');

	const offered = $derived((visits ?? []).filter((visit) => visit.pickable));
	const notOffered = $derived((visits ?? []).filter((visit) => !visit.pickable));

	const readClaims = () => loadClaims(practiceId, engagementId);
	const failure = (cause: unknown) => connectionOr(cause, "We couldn't load the Claims.");
	onMount(() => read.load(readClaims, failure));

	const claimHref = (claimId: string) =>
		resolve('/practices/[practiceId]/engagements/[engagementId]/claims/[claimId]', { practiceId, engagementId, claimId });

	const serviceDays = (item: ClaimSummary) =>
		item.firstServiceDate === item.lastServiceDate
			? formatCalendarDay(item.firstServiceDate)
			: `${formatCalendarDay(item.firstServiceDate)} to ${formatCalendarDay(item.lastServiceDate)}`;

	const visitWords = (visit: ClaimVisitOption) =>
		[formatCalendarDay(visit.serviceDate), visit.minutes ? lengthWords(visit.minutes) : 'no duration'].join(', ');

	async function open() {
		if (isLoadingVisits) return;
		isLoadingVisits = true;
		error = '';
		try {
			visits = await loadClaimVisits(practiceId, engagementId);
			chosen = [];
			pickError = '';
			isOpenerRefocused = false;
			isPicking = true;
		} catch (error_) {
			error = connectionOr(error_, 'We could not load the Visits.');
		} finally {
			isLoadingVisits = false;
		}
	}

	function cancel() {
		isOpenerRefocused = true;
		isPicking = false;
		pickError = '';
	}

	async function draft() {
		if (isDrafting) return;
		if (chosen.length === 0) {
			pickError = 'Choose at least one Visit to claim';
			return;
		}
		isDrafting = true;
		pickError = '';
		error = '';
		try {
			const result = await draftClaim(practiceId, engagementId, chosen);
			if ('refusal' in result) {
				error = result.refusal;
				return;
			}
			await goto(claimHref(result.claim.claimId));
		} finally {
			isDrafting = false;
		}
	}
</script>

<stack-l space="var(--space-3)">
	{#if read.state.status === 'loading'}
		<Skeleton label="Loading the Claims" />
	{:else if read.state.status === 'failed'}
		<ReadFailure message={read.state.message} variant="secondary" onRetry={async () => void (await read.refresh(readClaims, failure))} />
	{:else if claims}
		<Text text="A request to a Payer, such as Medicaid, to pay your Practice for care" tone="muted" />
		{#if claims.length === 0}
			<Text text={isPrivatePay ? 'Private pay, so no Claim to send' : 'No Claim yet.'} />
		{:else}
			<ul class="claims">
				{#each claims as item (item.claimId)}
					<li>
						<div class="top">
							<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the row stretches its one link over itself with the anchor's own ::after, which the Link atom does not draw -->
							<a href={claimHref(item.claimId)} class="what">{serviceDays(item)}</a>
							<Badge label={item.statusLabel} variant={claimBadgeVariant(item.statusState)} />
							{#if item.expectedCents !== undefined}
								<span class="figure">{formatMoney(item.expectedCents, 'usd')}</span>
							{/if}
						</div>
						{#if item.statusSince}
							<span class="muted">Since {item.statusSince}</span>
						{/if}
						{#if item.lineCount > 1}
							<span class="muted">{item.lineCount} Visits</span>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		{#if error}
			<Notice variant="error" message={error} />
		{/if}
		{#if isPicking}
			<stack-l space="var(--space-3)" {@attach cancelOnEscape(cancel)} {@attach keepsTyped(() => 'start-claim')}>
				<Heading level={3} text="Start a Claim" focusOnAppearing />
				{#if offered.length === 0}
					<Text text="No Visit can go on a Claim yet." />
				{:else}
					<CheckboxGroup
						legend="Which Visits are on this Claim?"
						hint="One Claim goes to one Payer."
						name="claim-visits"
						options={offered.map((visit) => ({
							value: visit.visitId,
							label: visitWords(visit),
							description: [visit.renderingName, visit.payerName].filter(Boolean).join(', ')
						}))}
						value={chosen}
						onChange={(next) => (chosen = next)}
						error={pickError || undefined}
					/>
				{/if}
				{#if notOffered.length > 0}
					<stack-l space="var(--space-2)">
						<Heading level={4} text="Visits that cannot go on a Claim" />
						<ul class="claims">
							{#each notOffered as visit (visit.visitId)}
								<li>
									<span class="what">{visitWords(visit)}</span>
									<span>{visit.reason}</span>
								</li>
							{/each}
						</ul>
					</stack-l>
				{/if}
				<cluster-l space="var(--space-related)">
					{#if offered.length > 0}
						<Button label="Draft the Claim" onClick={draft} loading={isDrafting} />
					{/if}
					<Button label="Cancel" variant="link" onClick={cancel} />
				</cluster-l>
			</stack-l>
		{:else if !isPrivatePay}
			<div><Button label="Start a Claim" variant="secondary" focusOnAppearing={isOpenerRefocused} onClick={open} loading={isLoadingVisits} /></div>
		{/if}
	{/if}
</stack-l>

<style>
	@layer components {
		/* jscpd:ignore-start -- the tinted list rows the Claims and Superbills sections on the record share: two lists of one shape */
		.claims {
			display: grid;
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.claims li {
			display: grid;
			gap: var(--space-1);
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-field);
			background-color: var(--color-surface-container);
			overflow-wrap: anywhere;
		}

		.top {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
		}

		.what {
			font-weight: var(--font-weight-semibold);
		}

		.claims li {
			position: relative;
		}

		a.what {
			color: inherit;
			text-decoration: none;
		}

		a.what::after {
			content: '';
			position: absolute;
			inset: 0;
			border-radius: inherit;
		}

		a.what:focus-visible {
			outline: none;
		}

		.claims li:has(a.what:focus-visible) {
			outline: var(--border-active) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.claims li:has(a.what:hover) {
			background-color: var(--color-surface-container-high);
		}

		.figure {
			font-variant-numeric: tabular-nums;
			font-weight: var(--font-weight-semibold);
		}

		.muted {
			color: var(--color-on-surface-variant);
		}
		/* jscpd:ignore-end */
	}
</style>
