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
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import ClaimStanding from './ClaimStanding.svelte';
	import CorrectionLine from './CorrectionLine.svelte';
	import SendClaim from './SendClaim.svelte';
	import { claimsPath, daysLeftWords, limitWords, loadClaim, namedFieldHelp, problemLink, type ClaimDraft, type ClaimLine, type ClaimProblem, type NamedField } from '../claim.js';
	import type { PracticeSession } from '../../../../+layout.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const read = new PageRead<ClaimDraft>();
	let draft = $state<ClaimDraft>();
	let attestError = $state('');

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const claimId = $derived(page.params.claimId!);
	const engagementHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId }));
	const session = $derived((page.data as { session: PracticeSession }).session);
	const hrefs = $derived({
		billingSetup: resolve('/practices/[practiceId]/settings/billing-setup', { practiceId }),
		payer: `${engagementHref}#payer`
	});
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

	function fact(field: NamedField, value: RecordFact): RecordFact {
		return isCorrection && isNamed(field) ? { ...value, tone: 'attention', more: 'The payer named this.' } : value;
	}

	function lineFacts(line: ClaimLine): RecordFact[] {
		const facts: RecordFact[] = [
			fact('code', { label: 'Code', icon: 'tag', value: [line.procedureCode, ...line.modifiers].join(' ') }),
			fact('units', { label: 'Units', icon: 'list-checks', value: `${line.units} ${line.units === 1 ? 'unit' : 'units'}` }),
			fact('placeOfService', { label: 'Place of service', icon: 'map-pin', value: `Place ${line.placeOfService}` }),
			fact('diagnosis', { label: 'Diagnosis', icon: 'clipboard-text', value: line.diagnosisCode }),
			fact('rendering', {
				label: 'Rendering Doula',
				avatar: { name: line.renderingName },
				value: line.renderingNpi ? `${line.renderingName}, NPI ${line.renderingNpi}` : line.renderingName
			}),
			{
				label: 'Expected amount',
				icon: 'coins',
				value: line.expectedCents === undefined ? 'Amount not known' : formatMoney(line.expectedCents, 'usd')
			}
		];
		if (line.daysLeft !== undefined) facts.push({ label: 'Deadline', icon: 'clock', value: daysLeftWords(line.daysLeft) });
		return facts;
	}

	function checkedAgainst(line: ClaimLine): string[] {
		return [
			`${line.payerName}, ${line.region ? line.region.replaceAll('-', ' ') : 'no region'}`,
			...(line.rateEffectiveFrom ? [`Rate in force from ${formatCalendarDay(line.rateEffectiveFrom)}`] : []),
			...line.limits.map((limit) => limitWords(limit))
		];
	}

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

{#snippet reasons(list: ClaimProblem[])}
	<ul class="reasons">
		{#each list as problem (problem.lineId ? `${problem.lineId} ${problem.code}` : problem.code)}
			{@const link = problemLink(problem.code, session, hrefs)}
			<li>
				<span>{problem.text}</span>
				{#if link}
					<Link href={link.href} label={link.label} />
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<DocumentPage title={heading} backHref={engagementHref} backLabel={data.clientName} read={read.frame('Loading the Claim')}>
	{#snippet content()}
		{#if draft}
			{@const claim = draft}
			<stack-l space="var(--space-5)">
				{#if claim.status === 'frozen' || isCorrection}
					<ClaimStanding {claim} claimPath="{claimsPath(practiceId, engagementId)}/{claimId}" onChange={(next) => (draft = next)} />
				{/if}
				{#if isCorrection}
					{#if claim.correction?.namedBecause}
						<Text text="The payer said: {claim.correction.namedBecause}" />
					{/if}
					{#if namedHelp}
						<Text text={namedHelp} />
					{/if}
				{/if}
				{#if wholeClaimProblems.length > 0}
					<section class="stops" aria-labelledby="stops-claim"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
						<Heading level={2} variant="section" id="stops-claim" text="What stops this Claim" />
						{@render reasons(wholeClaimProblems)}
					</section>
				{/if}
				{#if claim.warnings.length > 0}
					<ul class="rules" aria-label="Payer rules">
						{#each claim.warnings as warning (warning)}
							<li>{warning}</li>
						{/each}
					</ul>
				{/if}
				{#each claim.lines as line, index (line.lineId)}
					<section class="line" aria-labelledby="line-{line.lineId}"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
						<Heading level={2} variant="section" id="line-{line.lineId}" text="Line {index + 1}, {formatCalendarDay(line.serviceDate)}" />
						<RecordFacts facts={lineFacts(line)} isPacked />
						<ul class="rules">
							{#each checkedAgainst(line) as note (note)}
								<li>{note}</li>
							{/each}
						</ul>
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
							<Heading level={3} variant="card" id="stops-{line.lineId}" text="What stops line {index + 1}" />
							<div aria-labelledby="stops-{line.lineId}" role="group"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
								{@render reasons(problemsOn(line))}
							</div>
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

		.stops {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
		}

		.reasons {
			display: grid;
			gap: var(--space-3);
			margin: 0;
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-field);
			background-color: var(--color-warning-container);
			color: var(--color-warning);
			list-style: none;
		}

		.reasons li {
			display: grid;
			gap: var(--space-1);
			justify-items: start;
		}

		.rules {
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
			color: var(--color-on-surface-variant);
		}
	}
</style>
