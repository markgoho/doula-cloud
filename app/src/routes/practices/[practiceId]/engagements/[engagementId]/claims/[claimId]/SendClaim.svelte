<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { sendClaim, type ClaimDraft, type ClaimReference } from '../claim.js';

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

	const isUnanswered = $derived(claim.problems.some((problem) => problem.overridable && problem.code === 'payer_not_confirmed'));
	const isWithoutRemittance = $derived(claim.problems.some((problem) => problem.code === 'remittance_not_live'));

	async function send() {
		refusal = '';
		isSending = true;
		const result = await sendClaim(reference, {
			coverageConfirmedElsewhere: isUnanswered && isConfirmedElsewhere,
			paymentTrackedElsewhere: isWithoutRemittance && isTrackedElsewhere
		});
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

<section class="send" aria-labelledby="send-claim"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading level={2} variant="section" id="send-claim" text={claim.status === 'draft' ? 'Send this Claim' : 'Sent to the clearinghouse'} />
	{#if claim.status === 'draft'}
		<Text text="A sent Claim cannot be changed." />
		{#if isUnanswered}
			<Notice variant="error" message="The eligibility check did not answer, so coverage could not be confirmed." />
			<LabeledField label="I confirmed this Client's coverage another way" orientation="inline">
				{#snippet children(control)}
					<Checkbox {...control} checked={isConfirmedElsewhere} onChange={(checked) => (isConfirmedElsewhere = checked)} />
				{/snippet}
			</LabeledField>
		{/if}
		{#if isWithoutRemittance}
			<LabeledField label="I will track this payment outside DoulaCloud" orientation="inline">
				{#snippet children(control)}
					<Checkbox {...control} checked={isTrackedElsewhere} onChange={(checked) => (isTrackedElsewhere = checked)} />
				{/snippet}
			</LabeledField>
		{/if}
		{#if refusal}
			<Notice variant="error" message={refusal} />
		{/if}
		<div>
			<Button label="Send this Claim" loading={isSending} onClick={send} />
		</div>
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
			{#if submission.timelyBy}
				<Text text="The last day to send in time is {submission.timelyBy}." />
			{/if}
		{:else}
			<Notice variant="error" message="We could not reach the clearinghouse, so nothing was filed." />
			{#if refusal}
				<Notice variant="error" message={refusal} />
			{/if}
			<div>
				<Button label="Send again" loading={isSending} onClick={send} />
			</div>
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
