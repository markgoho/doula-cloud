<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import { EMPTY_DATE_PARTS, joinCalendarDay, type DateField, type DateParts } from '#lib/intakeDate.js';
	import DelayReason, { NONE_FITS } from './DelayReason.svelte';
	import MailClaim from './MailClaim.svelte';
	import { recordMailing, sendClaim, type ClaimDraft, type ClaimLateReason, type ClaimReference, type ClaimResult } from '../claim.js';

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
	let delayEnded = $state<DateParts>({ ...EMPTY_DATE_PARTS });
	let reasonError = $state<string>();
	let dateError = $state<{ message: string; fields?: DateField[] }>();

	const isUnanswered = $derived(claim.problems.some((problem) => problem.overridable && problem.code === 'payer_not_confirmed'));
	const isWithoutRemittance = $derived(claim.problems.some((problem) => problem.code === 'remittance_not_live'));

	const late = $derived(claim.late);
	const isUnfit = $derived(late !== undefined && (late.reasons.length === 0 || delayReason === NONE_FITS));
	const paperReason = $derived(late?.reasons.find((reason) => reason.code === delayReason && reason.onPaper));
	const heading = $derived.by(() => {
		if (claim.status === 'draft') return 'Send this Claim';
		return claim.submission?.mailedOn ? 'Mailed to the payer' : 'Sent to the clearinghouse';
	});

	function chooseReason(code: string) {
		delayReason = code;
		delayEnded = { ...EMPTY_DATE_PARTS };
		reasonError = undefined;
		dateError = undefined;
	}

	function delayStated(): { delayReason?: string; delayEndedOn?: string } | undefined {
		reasonError = undefined;
		dateError = undefined;
		if (!late) return {};
		const reason = late.reasons.find((offered) => offered.code === delayReason);
		if (!reason) {
			reasonError = 'Choose why this Claim is late';
			return undefined;
		}
		if (!reason.dateLabel) return { delayReason: reason.code };
		const ended = joinCalendarDay(delayEnded, reason.dateLabel);
		if (!ended.ok) {
			dateError = ended;
			return undefined;
		}
		if (ended.value === '') {
			dateError = { message: 'Enter this date' };
			return undefined;
		}
		return { delayReason: reason.code, delayEndedOn: ended.value };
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
		await settle(recordMailing(reference, { delayReason: delay.delayReason, delayEndedOn: delay.delayEndedOn, mailedOn }));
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
	<MailClaim {claim} {reason} isRecording={isSending} onRecord={record} />
{/snippet}

<section class="send" aria-labelledby="send-claim"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading level={2} variant="section" id="send-claim" text={heading} />
	{#if claim.status === 'draft'}
		<Text text="A sent Claim cannot be changed." />
		{@render delayQuestion(true)}
		{#if isUnanswered && !paperReason}
			<Notice variant="error" message="The eligibility check did not answer, so coverage could not be confirmed." />
			<LabeledField label="I confirmed this Client's coverage another way" orientation="inline">
				{#snippet children(control)}
					<Checkbox {...control} checked={isConfirmedElsewhere} onChange={(checked) => (isConfirmedElsewhere = checked)} />
				{/snippet}
			</LabeledField>
		{/if}
		{#if isWithoutRemittance && !paperReason}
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
		{:else if !isUnfit}
			<div>
				<Button label="Send this Claim" loading={isSending} onClick={send} />
			</div>
		{/if}
	{:else if claim.submission}
		{@const submission = claim.submission}
		{#if submission.status === 'sending'}
			<Text text="Sending. This can take a few minutes." />
		{:else if submission.mailedOn}
			<SummaryList
				rows={[
					{ label: 'Mailed', value: formatCalendarDay(submission.mailedOn) },
					{ label: 'Recorded by', value: `${submission.requestedByName}, ${formatCalendarDay(submission.recordedOn ?? submission.mailedOn)}` }
				]}
			/>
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
			{:else if submission.canSendAgain && !isUnfit}
				<div>
					<Button label="Send again" loading={isSending} onClick={send} />
				</div>
			{/if}
		{/if}
		{#if submission.delayReason}
			<Text text="Reason it was late: {submission.delayReason}" />
		{/if}
		{#if submission.eligibilityOverriddenByName}
			<Text text="{submission.eligibilityOverriddenByName} confirmed this Client's coverage another way." />
		{/if}
	{/if}
</section>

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
