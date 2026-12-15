<script lang="ts">
	/*
	 * Billing setup's Payer enrollments (#3469, spec #3461): the payers the
	 * Practice is enrolled or enrolling with, one row per transaction type,
	 * what each waits on and since when. An Owner or Admin picks a payer to
	 * start; DoulaCloud fills the request from the Practice's billing
	 * details and the clearinghouse's webhooks keep the rows true, so there
	 * is nothing to refresh. A rejection shows the clearinghouse's reason
	 * and "Send again", which is a new request.
	 *
	 * The BFF refuses a request before the agreement and consent are
	 * accepted and while consent is withdrawn; its message is shown as it
	 * comes. Nobody is emailed about an enrollment that is only taking time.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstant } from '#lib/dates.js';
	import {
		loadPayerEnrollments,
		sendPayerEnrollmentAgain,
		startPayerEnrollment,
		statusLabel,
		transactionLabel,
		waitingLabel,
		type PayerEnrollmentPayer,
		type PayerEnrollmentRow,
		type PayerEnrollments
	} from '#lib/payerEnrollments.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';

	interface Properties {
		practiceId: string;
		timezone: string;
	}

	let { practiceId, timezone }: Properties = $props();

	let overview = $state<PayerEnrollments | undefined>();
	let error = $state('');
	let isSubmitting = $state(false);
	let chosen = $state('');

	onMount(async () => {
		try {
			overview = await loadPayerEnrollments(apiFetchWithSession, practiceId);
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : 'Failed to load Payer enrollments';
		}
	});

	async function act(run: () => Promise<PayerEnrollments>) {
		error = '';
		isSubmitting = true;
		try {
			overview = await run();
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : 'Failed to save this change';
		} finally {
			isSubmitting = false;
		}
	}

	const start = () => act(() => startPayerEnrollment(apiFetchWithSession, practiceId, chosen));
	const sendAgain = (row: PayerEnrollmentRow) => act(() => sendPayerEnrollmentAgain(apiFetchWithSession, practiceId, row.id));

	const enrolled = $derived((overview?.payers ?? []).filter((payer) => payer.enrollments.length > 0));
	const options = $derived((overview?.payers ?? []).map((payer) => ({ value: payer.id, label: payer.name })));
	const missingText = $derived(overview?.missing.join(', ') ?? '');
	const billingDetails = $derived(resolve('/practices/[practiceId]/settings/billing-details', { practiceId }));

	function describe(row: PayerEnrollmentRow): string {
		const parts = [statusLabel(row.status)];
		const waiting = waitingLabel(row);
		if (waiting) parts.push(waiting);
		parts.push(`since ${formatInstant(row.since, timezone)}`);
		if (row.note) parts.push(row.note);
		return parts.join('. ');
	}

	const rowsOf = (payer: PayerEnrollmentPayer): SummaryListRow[] =>
		payer.enrollments.map((row) => ({ label: transactionLabel(row.transactionType), value: describe(row) }));
</script>

<stack-l space="var(--space-related)">
	<Heading level={2} variant="section" text="Payer enrollments" />
	<Text
		text="A payer lets your Practice check eligibility and send claims only after it enrolls you. DoulaCloud fills the request from your billing details, asks once for the whole Practice however many doulas you have, and keeps the status here."
	/>
	{#if error}
		<Notice variant="error" message={error} />
	{/if}
	{#if overview}
		{#if overview.missing.length > 0}
			<Notice variant="status" message={`Add your ${missingText} before you start an enrollment.`} />
			<Link href={billingDetails} label="Open Billing details" />
		{/if}
		{#each enrolled as payer (payer.id)}
			<stack-l space="var(--space-related)">
				<Heading level={3} variant="card" text={payer.name} />
				<SummaryList rows={rowsOf(payer)} />
				{#each payer.enrollments.filter((row) => row.canSendAgain) as row (row.id)}
					<Button
						variant="secondary"
						label={`Send ${transactionLabel(row.transactionType)} again`}
						loading={isSubmitting}
						onClick={() => sendAgain(row)}
					/>
				{/each}
			</stack-l>
		{/each}
		{#if overview.missing.length === 0}
			<LabeledField label="Payer to enroll with">
				{#snippet children({ id, describedBy, invalid })}
					<Select {id} {describedBy} {invalid} {options} bind:value={chosen} placeholder="Choose a payer" />
				{/snippet}
			</LabeledField>
			<Button label="Start enrollment" loading={isSubmitting} disabled={chosen === ''} onClick={start} />
		{/if}
	{:else if !error}
		<Text text="Loading Payer enrollments" />
	{/if}
</stack-l>
