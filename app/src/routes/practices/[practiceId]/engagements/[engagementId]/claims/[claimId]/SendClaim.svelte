<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import { EMPTY_DATE_PARTS, joinCalendarDay, type DateField, type DateParts } from '#lib/intakeDate.js';
	import DelayReason, { NONE_FITS } from './DelayReason.svelte';
	import MailClaim from './MailClaim.svelte';
	import ReviewCause from './ReviewCause.svelte';
	import { arrivalWords, recordMailing, sendClaim, type ClaimDraft, type ClaimLateReason, type ClaimReference, type ClaimResult } from '../claim.js';

	interface Properties {
		claim: ClaimDraft;
		reference: ClaimReference;
		onChange: (claim: ClaimDraft) => void;
		reload: () => Promise<void>;
	}

	let { claim, reference, onChange, reload }: Properties = $props();

	let isConfirmedElsewhere = $state(false);
	let isTrackedElsewhere = $state(false);
	let isSending = $state(false);
	let refusal = $state('');
	let delayReason = $state<string>();
	let reviewCause = $state<string>();
	let delayEnded = $state<DateParts>({ ...EMPTY_DATE_PARTS });
	let reasonError = $state<string>();
	let causeError = $state<string>();
	let dateError = $state<{ message: string; fields?: DateField[] }>();

	const isUnanswered = $derived(claim.problems.some((problem) => problem.overridable && problem.code === 'payer_not_confirmed'));
	const isWithoutRemittance = $derived(claim.problems.some((problem) => problem.code === 'remittance_not_live'));

	/**
	 * The send checks coverage itself, so a check nobody has made stops nothing.
	 */
	const isStopped = $derived(claim.status === 'draft' && claim.problems.some((problem) => !problem.overridable && problem.code !== 'payer_not_confirmed'));

	const late = $derived(claim.late);
	const isAnswered = $derived(claim.claimStatus.answerWaits === true && claim.claimStatus.action === undefined);
	const isSendOffered = $derived(!isStopped && !isAnswered);
	const isShown = $derived(!isStopped || isAnswered || late !== undefined || refusal !== '');
	const isUnfit = $derived(late !== undefined && (late.reasons.length === 0 || delayReason === NONE_FITS));
	const paperReason = $derived(late?.reasons.find((reason) => reason.code === delayReason && reason.onPaper));
	const forReview = $derived(late?.forReview);
	const causeDateLabel = $derived(forReview?.causes.find((cause) => cause.code === reviewCause)?.dateLabel);
	const heading = $derived(claim.status === 'draft' ? (isAnswered ? 'Record the mailing' : 'Send this Claim') : 'Sent to the clearinghouse');

	function chooseReason(code: string) {
		delayReason = code;
		reasonError = undefined;
		if (forReview) return;
		delayEnded = { ...EMPTY_DATE_PARTS };
		dateError = undefined;
	}

	function chooseCause(code: string) {
		reviewCause = code;
		delayEnded = { ...EMPTY_DATE_PARTS };
		causeError = undefined;
		dateError = undefined;
	}

	function dateStated(label: string): string | undefined {
		const ended = joinCalendarDay(delayEnded, label);
		if (ended.ok && ended.value !== '') return ended.value;
		dateError = ended.ok ? { message: 'Enter this date' } : ended;
		return undefined;
	}

	function delayStated(): { delayReason?: string; delayEndedOn?: string; reviewCause?: string } | undefined {
		reasonError = undefined;
		causeError = undefined;
		dateError = undefined;
		if (!late) return {};
		if (forReview && !causeDateLabel) causeError = 'Choose what caused the delay';
		const causeOn = causeDateLabel && dateStated(causeDateLabel);
		const reason = late.reasons.find((offered) => offered.code === delayReason);
		if (!reason) {
			reasonError = 'Choose why this Claim is late';
			return undefined;
		}
		if (forReview) return causeOn ? { delayReason: reason.code, delayEndedOn: causeOn, reviewCause } : undefined;
		if (!reason.dateLabel) return { delayReason: reason.code };
		const ended = dateStated(reason.dateLabel);
		return ended ? { delayReason: reason.code, delayEndedOn: ended } : undefined;
	}

	async function send() {
		refusal = '';
		const delay = delayStated();
		if (!delay) return;
		await settle(
			sendClaim(reference, {
				coverageConfirmedElsewhere: isUnanswered && isConfirmedElsewhere,
				paymentTrackedElsewhere: isWithoutRemittance && isTrackedElsewhere,
				...delay
			})
		);
	}

	async function record(mailedOn: string) {
		refusal = '';
		const delay = delayStated();
		if (!delay?.delayReason || !delay.delayEndedOn) return;
		await settle(recordMailing(reference, { ...delay, delayReason: delay.delayReason, delayEndedOn: delay.delayEndedOn, mailedOn }));
	}

	async function settle(write: Promise<ClaimResult>) {
		isSending = true;
		const result = await write;
		isSending = false;
		if ('claim' in result) {
			isConfirmedElsewhere = false;
			isTrackedElsewhere = false;
			onChange(result.claim);
			return;
		}
		refusal = result.refusal;
		await reload();
	}
</script>

{#snippet delayQuestion(isEndShown: boolean)}
	{#if forReview}
		<ReviewCause
			{forReview}
			chosen={reviewCause}
			onChoose={chooseCause}
			causeOn={delayEnded}
			onCauseOn={(parts) => (delayEnded = parts)}
			{causeError}
			{dateError}
		/>
	{/if}
	{#if late}
		<DelayReason
			{late}
			chosen={delayReason}
			onChoose={chooseReason}
			endedOn={delayEnded}
			onEndedOn={(parts) => (delayEnded = parts)}
			{reasonError}
			{dateError}
			{isEndShown}
		/>
	{/if}
{/snippet}

{#snippet mailing(reason: ClaimLateReason)}
	<MailClaim {claim} {reason} arrives={arrivalWords(reason.days, reason.dateLabel ?? causeDateLabel ?? 'Date of the cause', delayEnded)} isRecording={isSending} onRecord={record} />
{/snippet}

{#if isShown}
	<section class="send" {@attach keepsTyped(() => `send-claim:${reference.claimId}`)} aria-labelledby="send-claim"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<Heading level={2} variant="section" id="send-claim" text={heading} />
		{#if claim.status === 'draft'}
			{#if !isAnswered}
				<Text text="A sent Claim cannot be changed." />
			{/if}
			{@render delayQuestion(true)}
			{#if isUnanswered && !paperReason && isSendOffered}
				<Notice variant="error" message="The eligibility check did not answer, so coverage could not be confirmed." />
				<LabeledField label="I confirmed this Client's coverage another way" orientation="inline">
					{#snippet children(control)}
						<Checkbox {...control} checked={isConfirmedElsewhere} onChange={(checked) => (isConfirmedElsewhere = checked)} />
					{/snippet}
				</LabeledField>
			{/if}
			{#if isWithoutRemittance && !paperReason && isSendOffered}
				<LabeledField label="I will track this payment outside DoulaCloud" orientation="inline">
					{#snippet children(control)}
						<Checkbox {...control} checked={isTrackedElsewhere} onChange={(checked) => (isTrackedElsewhere = checked)} />
					{/snippet}
				</LabeledField>
			{/if}
			{#if refusal}
				<Notice variant="error" message={refusal} />
			{/if}
			{#if paperReason}
				{@render mailing(paperReason)}
			{:else if !isUnfit && isSendOffered}
				<div>
					<Button label="Send this Claim" loading={isSending} onClick={send} />
				</div>
			{/if}
		{:else if claim.submission}
			{@const submission = claim.submission}
			{#if submission.status === 'sending'}
				<Text text="Sending. This can take a few minutes." />
			{:else if submission.status === 'sent'}
				<Text text="Sent." />
			{:else if submission.status === 'not_sent'}
				<Notice variant="error" message="Not sent. The clearinghouse refused this Claim before the payer saw it." />
				<ul class="reasons" aria-label="Why it was not sent">
					{#each submission.notSentReasons ?? [] as reason (reason)}
						<li>{reason}</li>
					{/each}
				</ul>
			{:else}
				<Notice variant="error" message="Nothing was filed." />
				{@render delayQuestion(false)}
				{#if refusal}
					<Notice variant="error" message={refusal} />
				{/if}
				{#if paperReason}
					{@render mailing(paperReason)}
				{:else if submission.canSendAgain && !isUnfit && !isAnswered}
					<div>
						<Button label="Send again" loading={isSending} onClick={send} />
					</div>
				{/if}
			{/if}
			{#if submission.delayReason}
				<Text text="Reason it was late: {submission.delayReason}" />
			{/if}
			{#if submission.reviewCause && submission.reviewCauseOn}
				<Text text="Cause for the review: {submission.reviewCause}, {formatCalendarDay(submission.reviewCauseOn)}" />
			{/if}
			{#if submission.eligibilityOverriddenByName}
				<Text text="{submission.eligibilityOverriddenByName} confirmed this Client's coverage another way." />
			{/if}
		{/if}
	</section>
{/if}

<style>
	@layer components {
		.send {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.reasons {
			margin: 0;
			padding-inline-start: var(--space-4);
		}
	}
</style>
