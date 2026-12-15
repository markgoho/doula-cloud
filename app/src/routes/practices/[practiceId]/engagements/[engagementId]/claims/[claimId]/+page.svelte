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
	import SendClaim from './SendClaim.svelte';
	import { claimsPath, daysLeftWords, limitWords, loadClaim, type ClaimDraft, type ClaimLine } from '../claim.js';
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

<DocumentPage title={heading} backHref={engagementHref} backLabel={data.clientName} read={read.frame('Loading the Claim')}>
	{#snippet content()}
		{#if draft}
			{@const claim = draft}
			<stack-l space="var(--space-5)">
				{#if claim.status === 'frozen'}
					<ClaimStanding {claim} claimPath="{claimsPath(practiceId, engagementId)}/{claimId}" onChange={(next) => (draft = next)} />
					<Notice variant="info" message="This Claim was sent, so it can no longer be changed." />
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
							<div><dt>Code</dt><dd>{[line.procedureCode, ...line.modifiers].join(' ')}</dd></div>
							<div><dt>Units</dt><dd>{line.units}</dd></div>
							<div><dt>Place of service</dt><dd>{line.placeOfService}</dd></div>
							<div><dt>Diagnosis</dt><dd>{line.diagnosisCode}</dd></div>
							<div><dt>Rendering Doula</dt><dd>{line.renderingName}{line.renderingNpi ? `, NPI ${line.renderingNpi}` : ''}</dd></div>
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
				<SendClaim {claim} sendPath="{claimsPath(practiceId, engagementId)}/{claimId}/send" onChange={(next) => (draft = next)} reload={reloadClaim} />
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

		.facts dt {
			font-weight: var(--font-weight-semibold);
		}

		.facts dd {
			margin: 0;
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
