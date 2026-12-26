<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import RecordPaperAnswer from './RecordPaperAnswer.svelte';
	import RecordReview from './RecordReview.svelte';
	import RecordPayerAnswer from './RecordPayerAnswer.svelte';
	import VoidClaim from './VoidClaim.svelte';
	import { reviewStepRows, spokenAnswerRows, stepClaim, type ClaimDraft, type ClaimReference, type ClaimStep } from '../claim.js';

	interface Properties {
		claim: ClaimDraft;
		reference: ClaimReference;
		onChange: (claim: ClaimDraft) => void;
	}

	let { claim, reference, onChange }: Properties = $props();

	let isWorking = $state(false);
	let refusal = $state('');

	const standing = $derived(claim.claimStatus);
	const action = $derived(standing.action);
	const isButton = $derived(action?.code === 'check_status' || action?.code === 'refile' || action?.code === 'correct');

	const standingFacts = $derived.by<RecordFact[]>(() => {
		const facts: RecordFact[] = [];
		if (standing.since) {
			facts.push({ label: 'Since', icon: 'calendar-blank', value: `Since ${standing.since}` });
		}
		if (standing.deadline) {
			facts.push({ label: standing.deadline.label, icon: 'clock', value: `${standing.deadline.label}: ${formatCalendarDay(standing.deadline.date)}` });
		}
		if (standing.correctionsLeft !== undefined) {
			facts.push({
				label: 'Corrections left',
				icon: 'pencil-simple',
				value: `${standing.correctionsLeft} ${standing.correctionsLeft === 1 ? 'correction' : 'corrections'} left`
			});
		}
		return facts;
	});

	const isHeldForDoula = $derived(claim.lines.some((line) => line.doulaChange));

	const reviewRows = $derived.by(() => {
		const review = standing.review;
		if (!review && (isHeldForDoula || standing.state !== 'cannot_send_again')) return [];
		if (!review) return [{ label: 'Review or appeal', value: 'None on record' }];
		if (review.canRecordAnswer) return [];
		return [
			...(review.requestBy ? [{ label: 'Ask by', value: formatCalendarDay(review.requestBy) }] : []),
			{ label: 'Review', value: review.name },
			{ label: 'For', value: review.for },
			{ label: 'Needs', value: review.needs },
			{ label: 'Form', value: review.form },
			...(review.requestBy ? [] : [{ label: 'Time to ask', value: `${review.days} days from the date of that denial` }]),
			...review.sendTo.map((address, index) => ({ label: index === 0 ? 'Send to' : 'Or', value: address }))
		];
	});

	const refusedWithdrawals = $derived(
		(claim.refusedWithdrawals ?? []).map((refused) => [
			{ label: 'Withdrawal not accepted', value: formatCalendarDay(refused.answeredOn) },
			{ label: 'Payer says', value: refused.payerSays },
			{ label: 'Withdrawal sent', value: `${formatCalendarDay(refused.sentOn)}, ${refused.sentByName}` }
		])
	);

	function stepFor(code: string): ClaimStep {
		if (code === 'refile') return 'refile';
		return code === 'correct' ? 'correct' : 'check-status';
	}

	async function act(step: ClaimStep) {
		refusal = '';
		isWorking = true;
		const result = await stepClaim(reference, step);
		isWorking = false;
		if ('refusal' in result) {
			refusal = result.refusal;
			return;
		}
		onChange(result.claim);
	}
</script>

<section class="standing" aria-labelledby="claim-standing"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading level={2} variant="section" id="claim-standing" text={standing.label} />
	{#if standing.reason}
		<Text text={standing.reason} />
	{/if}
	{#if standingFacts.length > 0}
		<RecordFacts facts={standingFacts} isPacked />
	{/if}
	{#if standing.deadline?.note}
		<Text text={standing.deadline.note} tone="muted" />
	{/if}
	{#if reviewRows.length > 0}
		<SummaryList rows={reviewRows} />
	{/if}
	{#if standing.review && !standing.review.canRecordAnswer}
		<Link href={standing.review.formUrl} label="Open the {standing.review.form}" />
	{/if}
	{#key claim.reviewSteps?.length}
		{#if standing.review?.canRecordAnswer}
			<RecordReview step="review-answer" isAgain={claim.reviewSteps?.[0]?.step !== 'asked'} {reference} {onChange} />
		{/if}
		{#if standing.review?.canRecordRequest}
			<RecordReview step="review-request" isAgain={standing.review.canRecordAnswer === true} askBy={standing.review.askBy} {reference} {onChange} />
		{/if}
	{/key}
	{#each claim.reviewSteps ?? [] as recorded, index (index)}
		<SummaryList rows={reviewStepRows(recorded)} />
	{/each}
	{#if action}
		{#if isButton}
			<div>
				<Button
					label={action.text}
					variant={action.code === 'refile' ? 'secondary' : 'primary'}
					loading={isWorking}
					onClick={() => act(stepFor(action.code))}
				/>
			</div>
		{:else if action.code !== 'send'}
			<Text text={action.text} />
		{/if}
	{/if}
	{#if standing.canCheckStatus}
		<div>
			<Button label="Check status" variant="secondary" loading={isWorking} onClick={() => act('check-status')} />
		</div>
	{/if}
	{#if standing.canRecordAnswer}
		{#key claim.spokenAnswers?.length}
			<RecordPayerAnswer {reference} {onChange} />
		{/key}
	{/if}
	{#if standing.paperAnswer}
		{#key claim.spokenAnswers?.length}
			<RecordPaperAnswer question={standing.paperAnswer} {reference} {onChange} />
		{/key}
	{/if}
	{#if standing.canVoid}
		<VoidClaim {reference} {onChange} />
	{/if}
	{#each claim.spokenAnswers ?? [] as said, index (index)}
		<SummaryList rows={spokenAnswerRows(said)} />
	{/each}
	{#each refusedWithdrawals as rows, index (index)}
		<SummaryList {rows} />
	{/each}
	{#if refusal}
		<Notice variant="error" message={refusal} />
	{/if}
</section>

<style>
	@layer components {
		.standing {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}
	}
</style>
