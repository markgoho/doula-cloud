<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { formatMoney } from '#lib/money.js';
	import { isAmbientContractor } from '#lib/roles.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import RuleSources from '#lib/components/molecules/RuleSources.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import ClaimStanding from './ClaimStanding.svelte';
	import CorrectionLine from './CorrectionLine.svelte';
	import DeleteDraft from './DeleteDraft.svelte';
	import LineException from './LineException.svelte';
	import MailingForm from './MailingForm.svelte';
	import Mailings from './Mailings.svelte';
	import NextPayer from './NextPayer.svelte';
	import SendClaim from './SendClaim.svelte';
	import { attestClaimLine, daysLeftWords, deleteClaimDraft, DOULA_ON_NEW_CLAIM, doulaChangeWords, limitWords, loadClaim, namedFieldHelp, paidWords, problemLink, reasonWordsOf, recordPastMailing, refillClaimLine, type ClaimDraft, type ClaimLine, type ClaimProblem, type NamedField } from '../claim.js';
	import type { PracticeSession } from '../../../../+layout.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const read = new PageRead<ClaimDraft>();
	let draft = $state<ClaimDraft>();
	let attestError = $state('');
	let refillError = $state<{ lineId: string; text: string }>();
	let refilledLineId = $state('');

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const claimId = $derived(page.params.claimId!);
	const reference = $derived({ practiceId, engagementId, claimId });
	const engagementHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId }));
	const session = $derived((page.data as { session: PracticeSession }).session);
	const clientHref = $derived(resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId: data.clientId }));
	const hrefs = $derived({
		billingSetup: resolve('/practices/[practiceId]/settings/billing-setup', { practiceId }),
		claimCharges: resolve('/practices/[practiceId]/settings/claim-charges', { practiceId }),
		payer: `${engagementHref}#payer`,
		visits: `${engagementHref}#visits`,
		birthOutcome: `${engagementHref}#birth-outcome`,
		telehealthConsent: `${clientHref}#telehealth-consent`,
		writtenRecommendation: `${clientHref}#written-recommendation`
	});
	const isAmountClosed = $derived(isAmbientContractor(session));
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

	const isCorrection = $derived(draft?.status === 'draft' && draft.correction !== undefined);
	const isFirstDraft = $derived(draft?.status === 'draft' && draft.version === 1);
	const isAnswered = $derived(draft?.claimStatus.answerWaits === true);
	const isClosed = $derived(draft?.claimStatus.state === 'cannot_send_again');
	const mailings = $derived(draft?.submission?.mailings);
	const named = $derived(draft?.correction?.namedField);
	const isEveryDoulaGone = $derived(draft?.lines.every((line) => line.renderingHasLeft));
	const namedHelp = $derived.by(() => {
		if (named === 'rendering' && draft?.correction?.withdrawForDoula) return isClosed ? undefined : DOULA_ON_NEW_CLAIM;
		return named && !(named === 'rendering' && isEveryDoulaGone) ? namedFieldHelp[named] : undefined;
	});
	let dropError = $state('');

	const isNamed = (field: NamedField) => named === field;

	function fact(field: NamedField, value: RecordFact): RecordFact {
		return isCorrection && isNamed(field) ? { ...value, tone: 'attention', more: ['The payer named this.', value.more].filter(Boolean).join(' ') } : value;
	}

	function lineFacts(line: ClaimLine): RecordFact[] {
		return [
			fact('code', { label: 'Code', icon: 'tag', value: [line.procedureCode, ...line.modifiers].join(' ') }),
			fact('units', { label: 'Units', icon: 'list-checks', value: `${line.units} ${line.units === 1 ? 'unit' : 'units'}` }),
			fact('placeOfService', { label: 'Place of service', icon: 'map-pin', value: `Place ${line.placeOfService}` }),
			fact('diagnosis', { label: 'Diagnosis', icon: 'clipboard-text', value: line.diagnosisCode }),
			fact('rendering', {
				...(line.doulaChange && { tone: 'attention' as const }),
				label: 'Rendering Doula',
				avatar: { name: line.renderingName },
				value: line.renderingNpi ? `${line.renderingName}, NPI ${line.renderingNpi}` : line.renderingName,
				more: line.doulaChange ? doulaChangeWords(line.doulaChange, draft?.status === 'draft') : line.sentUnderName && `As sent: ${line.sentUnderName}`
			}),
			...(isAmountClosed ? [] : amountFacts(line)),
			...outcomeFacts(line)
		];
	}

	function amountFacts(line: ClaimLine): RecordFact[] {
		return [
			{
				label: 'Charge',
				icon: 'receipt',
				value: line.chargeCents === undefined ? 'No charge set' : `${formatMoney(line.chargeCents, 'usd')} charge`
			},
			{
				label: 'Expected amount',
				icon: 'coins',
				value: line.expectedCents === undefined ? 'Expected amount not known' : `${formatMoney(line.expectedCents, 'usd')} expected`
			}
		];
	}

	function outcomeFacts({ paid, daysLeft, expectedCents }: ClaimLine): RecordFact[] {
		if (!paid) return [{ label: 'Deadline', icon: 'clock', value: daysLeft === undefined ? 'Filing window not on record' : daysLeftWords(daysLeft) }];
		const { paidCents } = paid;
		if (paidCents === undefined) {
			const said = reasonWordsOf(paid);
			return said ? [{ label: 'Payer said', icon: 'hand-coins', value: said }] : [];
		}
		return [
			{
				label: 'Paid by the payer',
				icon: 'hand-coins',
				...paidWords({ ...paid, paidCents }, expectedCents !== undefined),
				...(paid.compared === 'paid_less' && { tone: 'attention' as const })
			}
		];
	}

	function checkedAgainst(line: ClaimLine): string[] {
		return [
			`${line.payerName}, ${line.region ? line.region.replaceAll('-', ' ') : 'no region'}`,
			...(line.rateEffectiveFrom ? [`Rate in force from ${formatCalendarDay(line.rateEffectiveFrom)}`] : []),
			...line.limits.map((limit) => limitWords(limit))
		];
	}

	const rulesBehind = (line: ClaimLine) => draft?.rules.filter((rule) => line.ruleIds.includes(rule.id)) ?? [];

	async function dropCorrection() {
		dropError = '';
		const refused = await deleteClaimDraft(reference);
		if (refused) {
			dropError = refused.refusal;
			return;
		}
		await reloadClaim();
	}

	async function reloadClaim() {
		draft = await loadClaim(practiceId, engagementId, claimId);
	}

	const openEngagement = () => goto(engagementHref);

	const afterRemoval = (isClaimDeleted: boolean) => (isClaimDeleted ? openEngagement() : reloadClaim());

	async function refill(line: ClaimLine) {
		refillError = undefined;
		refilledLineId = '';
		const result = await refillClaimLine(reference, line.lineId);
		if ('refusal' in result) {
			refillError = { lineId: line.lineId, text: result.refusal };
			return;
		}
		draft = result.claim;
		refilledLineId = line.lineId;
	}

	async function attest(line: ClaimLine) {
		attestError = '';
		const result = await attestClaimLine(reference, line.lineId);
		if ('refusal' in result) {
			attestError = result.refusal;
			return;
		}
		draft = result.claim;
	}
</script>

{#snippet reasons(list: ClaimProblem[])}
	<ul class="reasons">
		{#each list as problem (`${problem.lineId ?? ''} ${problem.code} ${problem.text}`)}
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
				{#if claim.status === 'frozen' || isCorrection || isClosed || claim.claimStatus.review || isAnswered}
					<ClaimStanding {claim} {reference} onChange={(next) => (draft = next)} />
				{/if}
				{#if claim.nextPayers || claim.removable}
					<NextPayer {claim} {isCorrection} {reference} onRemoved={afterRemoval} />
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
						<RuleSources summary="Rules and sources for line {index + 1}" rules={rulesBehind(line)} />
						{#if line.nowOnClaimId}
							<Link href={resolve('/practices/[practiceId]/engagements/[engagementId]/claims/[claimId]', { practiceId, engagementId, claimId: line.nowOnClaimId })} label="Open the new Claim for line {index + 1}" />
						{:else if line.isOnSuperbill}
							<Text text="On a Superbill" />
						{:else if line.isRemoved}
							<Text text="Removed from this Claim" />
						{/if}
						{#if line.paidOnClaimId}
							<Link href={resolve('/practices/[practiceId]/engagements/[engagementId]/claims/[claimId]', { practiceId, engagementId, claimId: line.paidOnClaimId })} label="Open the earlier Claim for line {index + 1}" />
						{/if}
						{#if isCorrection && claim.correction && !isClosed}
							<CorrectionLine
								{line}
								position={index + 1}
								placesOfService={claim.correction.placesOfService}
								diagnoses={claim.correction.diagnoses}
								{reference}
								onChange={(next) => (draft = next)}
							/>
						{/if}
						{#if line.exception || line.exceptionOptions}
							<LineException {line} position={index + 1} {reference} onChange={(next) => (draft = next)} />
						{/if}
						{#if line.asksAttestation}
							{#if line.practitionerAttestedAt}
								<Text text="{line.practitionerAttestedByName} attested that a licensed practitioner attended the birth." />
							{:else if !line.renderingHasLeft}
								<stack-l space="var(--space-2)">
									<Text text="Licensed practitioner at the birth" tone="muted" />
									<Button label="Attest attendance" variant="secondary" onClick={() => attest(line)} />
								</stack-l>
							{/if}
						{/if}
						{#if problemsOn(line).length > 0}
							<Heading level={3} variant="card" id="stops-{line.lineId}" text="What stops line {index + 1}" />
							<div aria-labelledby="stops-{line.lineId}" role="group"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
								{@render reasons(problemsOn(line))}
							</div>
							{#if problemsOn(line).some((problem) => problem.code === 'visit_changed')}
								<div>
									<Button label="Update line {index + 1} from the Visit" variant="secondary" onClick={() => refill(line)} />
								</div>
							{/if}
						{/if}
						{#if refillError?.lineId === line.lineId}
							<Notice variant="error" message={refillError.text} isFocusedOnAppear />
						{/if}
						{#if refilledLineId === line.lineId}
							<Notice variant="status" message="Line {index + 1} updated from the Visit." isFocusedOnAppear />
						{/if}
					</section>
				{/each}
				{#if isCorrection && !isAnswered}
					<div>
						<Button label="Drop this correction" variant="secondary" onClick={dropCorrection} />
					</div>
					{#if dropError}
						<Notice variant="error" message={dropError} />
					{/if}
				{/if}
				{#if mailings}
					<Mailings {claim} {mailings} {reference} onChange={(next) => (draft = next)} />
				{:else if !isClosed || (claim.submission?.status === 'sent' && claim.submission.reviewCause)}
					<SendClaim {claim} {reference} onChange={(next) => (draft = next)} reload={reloadClaim} />
				{/if}
				{#if claim.mailing?.lastDay && !mailings}
					<MailingForm
						id="past-mailing"
						summary="Record a mailing from {formatCalendarDay(claim.mailing.lastDay)} or earlier"
						button="Record the mailing"
						question={claim.mailing}
						write={(stated) => recordPastMailing(reference, stated)}
						onChange={(next) => (draft = next)}
					/>
				{/if}
				{#if isFirstDraft && !isAnswered}
					<DeleteDraft {reference} onDeleted={openEngagement} />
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
