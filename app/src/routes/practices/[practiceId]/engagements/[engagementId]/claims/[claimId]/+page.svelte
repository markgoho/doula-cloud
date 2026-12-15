<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { apiErrorMessage } from '#lib/apiErrorMessage.js';
	import { formatMoney } from '#lib/money.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import ClaimStanding from './ClaimStanding.svelte';
	import CorrectionLine from './CorrectionLine.svelte';
	import SendClaim from './SendClaim.svelte';
	import { claimsPath, daysLeftWords, limitWords, loadClaim, namedFieldHelp, type ClaimDraft, type ClaimLine, type NamedField } from '../claim.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const read = new PageRead<ClaimDraft>();
	let draft = $state<ClaimDraft>();
	let attestError = $state('');

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const claimId = $derived(page.params.claimId!);
	const engagementHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId }));
	const heading = $derived(`Claim for ${data.clientDisplayName}`);

	onMount(() =>
		read.load(async () => {
			const loaded = await loadClaim(practiceId, engagementId, claimId);
			draft = loaded;
			return loaded;
		}, 'We could not load this Claim.')
	);

	const problemsOn = (line: ClaimLine) => draft?.problems.filter((problem) => problem.lineId === line.lineId) ?? [];
	const wholeClaimProblems = $derived(draft?.problems.filter((problem) => !problem.lineId) ?? []);

	const isCorrection = $derived(draft?.status === 'draft' && draft.frequencyCode === '7');
	const isClosed = $derived(draft?.claimStatus.state === 'cannot_send_again');
	const named = $derived(draft?.correction?.namedField);
	const namedHelp = $derived(named ? namedFieldHelp[named] : undefined);
	let dropError = $state('');

	const isNamed = (field: NamedField) => named === field;

	async function dropCorrection() {
		dropError = '';
		const response = await apiFetchWithSession(`${claimsPath(practiceId, engagementId)}/${claimId}`, { method: 'DELETE' });
		if (!response.ok) {
			dropError = await apiErrorMessage(response);
			return;
		}
		await reloadClaim();
	}

	async function reloadClaim() {
		draft = await loadClaim(practiceId, engagementId, claimId);
	}

	async function attest(line: ClaimLine) {
		attestError = '';
		const response = await apiFetchWithSession(
			`${claimsPath(practiceId, engagementId)}/${claimId}/lines/${line.lineId}/practitioner-attestation`,
			{ method: 'PUT' }
		);
		if (!response.ok) {
			attestError = await apiErrorMessage(response);
			return;
		}
		draft = (await response.json()) as ClaimDraft;
	}
</script>

{#snippet flag(field: NamedField)}
	{#if isCorrection && isNamed(field)}
		<span class="flag">The payer named this.</span>
	{/if}
{/snippet}

<DocumentPage title={heading} backHref={engagementHref} backLabel={data.clientName} read={read.frame('Loading the Claim')}>
	{#snippet content()}
		{#if draft}
			{@const claim = draft}
			<stack-l space="var(--space-5)">
				{#if claim.status === 'frozen'}
					<ClaimStanding {claim} claimPath="{claimsPath(practiceId, engagementId)}/{claimId}" onChange={(next) => (draft = next)} />
					<Notice variant="info" message="This Claim was sent, so it can no longer be changed." />
				{:else if isCorrection}
					<Notice variant="info" message="You are correcting the Claim you sent. Change what the payer named, then send it. Nothing goes until you do." />
					<ClaimStanding {claim} claimPath="{claimsPath(practiceId, engagementId)}/{claimId}" onChange={(next) => (draft = next)} />
					{#if claim.correction?.namedBecause}
						<Text text="The payer said: {claim.correction.namedBecause}" />
					{/if}
					{#if namedHelp}
						<Text text={namedHelp} />
					{/if}
				{:else if claim.problems.length === 0}
					<Notice variant="info" message="Nothing stands in the way of sending this Claim." />
				{:else}
					<Notice variant="info" message="This Claim cannot be sent yet. Each reason is below, with the line it is about." />
				{/if}
				{#if wholeClaimProblems.length > 0}
					<ul class="reasons" aria-label="Reasons this Claim cannot be sent">
						{#each wholeClaimProblems as problem (problem.code)}
							<li>{problem.text}</li>
						{/each}
					</ul>
				{/if}
				{#each claim.warnings as warning (warning)}
					<Text text={warning} />
				{/each}
				{#each claim.lines as line, index (line.lineId)}
					<section class="line" aria-labelledby="line-{line.lineId}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
						<Heading level={2} variant="section" id="line-{line.lineId}" text="Line {index + 1}, {line.serviceDate}" />
						<dl class="facts">
							<div class:named={isCorrection && isNamed('code')}>
								<dt>Code</dt><dd>{[line.procedureCode, ...line.modifiers].join(' ')}{@render flag('code')}</dd>
							</div>
							<div class:named={isCorrection && isNamed('units')}>
								<dt>Units</dt><dd>{line.units}{@render flag('units')}</dd>
							</div>
							<div class:named={isCorrection && isNamed('placeOfService')}>
								<dt>Place of service</dt><dd>{line.placeOfService}{@render flag('placeOfService')}</dd>
							</div>
							<div class:named={isCorrection && isNamed('diagnosis')}>
								<dt>Diagnosis</dt><dd>{line.diagnosisCode}{@render flag('diagnosis')}</dd>
							</div>
							<div class:named={isCorrection && isNamed('rendering')}>
								<dt>Rendering Doula</dt><dd>{line.renderingName}{line.renderingNpi ? `, NPI ${line.renderingNpi}` : ''}{@render flag('rendering')}</dd>
							</div>
							<div>
								<dt>Expected amount</dt>
								<dd>{line.expectedCents === undefined ? 'Not known' : formatMoney(line.expectedCents, 'usd')}</dd>
							</div>
							<div>
								<dt>Checked against</dt>
								<dd>
									{line.payerName}, {line.region ? line.region.replaceAll('-', ' ') : 'no region'}
									{line.rateEffectiveFrom ? `, rate in force from ${line.rateEffectiveFrom}` : ''}
									{#each line.limits as limit, position (position)}<span class="limit">{limitWords(limit)}</span>{/each}
								</dd>
							</div>
							{#if line.daysLeft !== undefined}
								<div><dt>Deadline</dt><dd>{daysLeftWords(line.daysLeft)}</dd></div>
							{/if}
						</dl>
						{#if isCorrection && !isClosed}
							<CorrectionLine
								{line}
								position={index + 1}
								linePath="{claimsPath(practiceId, engagementId)}/{claimId}/lines/{line.lineId}"
								onChange={(next) => (draft = next)}
							/>
						{/if}
						{#if line.serviceId === 'birth'}
							{#if line.practitionerAttestedAt}
								<Text text="{line.practitionerAttestedByName} attested that a licensed practitioner attended the birth." />
							{:else}
								<div>
									<Button label="Attest that a licensed practitioner attended" variant="secondary" onClick={() => attest(line)} />
								</div>
							{/if}
						{/if}
						{#if problemsOn(line).length > 0}
							<ul class="reasons" aria-label="Reasons line {index + 1} cannot be sent">
								{#each problemsOn(line) as problem (problem.code)}
									<li>{problem.text}</li>
								{/each}
							</ul>
						{/if}
					</section>
				{/each}
				{#if isCorrection}
					<div>
						<Button label="Drop this correction" variant="secondary" onClick={dropCorrection} />
					</div>
					{#if dropError}
						<Notice variant="error" message={dropError} />
					{/if}
				{/if}
				{#if !isClosed}
					<SendClaim {claim} sendPath="{claimsPath(practiceId, engagementId)}/{claimId}/send" onChange={(next) => (draft = next)} reload={reloadClaim} />
				{/if}
				{#if attestError}
					<Notice variant="error" message={attestError} />
				{/if}
			</stack-l>
		{/if}
	{/snippet}
</DocumentPage>

<style>
	@layer components {
		.line {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.facts {
			display: grid;
			gap: var(--space-2);
			margin: 0;
		}

		.facts div {
			display: grid;
			gap: var(--space-1);
		}

		.facts div.named {
			border-inline-start: var(--border-active) solid var(--color-warning);
			padding-inline-start: var(--space-3);
		}

		.facts dt {
			font-weight: var(--font-weight-semibold);
		}

		.facts dd {
			margin: 0;
		}

		.flag {
			display: block;
			font-weight: var(--font-weight-semibold);
		}

		.limit {
			display: block;
		}

		.reasons {
			margin: 0;
			padding-inline-start: var(--space-4);
		}
	}
</style>
