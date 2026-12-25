<script lang="ts">
	/*
	 * Claims' Payer enrollments (#3469, spec #3461): the payers the
	 * Practice is enrolled or enrolling with, one row per transaction type,
	 * what each waits on and since when. An Owner or Admin picks a payer to
	 * start; DoulaCloud fills the request from the Practice's billing
	 * details and the clearinghouse's webhooks keep the rows true, so there
	 * is nothing to refresh. A transaction the payer needs no enrollment for
	 * says so and is never asked for (#3868). A rejection shows the clearinghouse's reason
	 * and "Send again", which is a new request.
	 *
	 * An enrollment is drafted in one request and sent in the next (#3859).
	 * A payer left with drafts offers "Send enrollment".
	 *
	 * The BFF refuses a request before the agreement and consent are
	 * accepted and while consent is withdrawn; its message is shown as it
	 * comes. Nobody is emailed about an enrollment that is only taking time.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstant } from '#lib/dates.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import {
		acceptNpiCheck,
		loadPayerEnrollments,
		needLabel,
		sendPayerEnrollmentAgain,
		sendPayerEnrollments,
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
	import NpiCheck from './NpiCheck.svelte';

	interface Properties {
		practiceId: string;
		timezone: string;
	}

	let { practiceId, timezone }: Properties = $props();

	const onSaved = onSettingSaved();

	let overview = $state<PayerEnrollments | undefined>();
	let error = $state('');
	let isSubmitting = $state(false);
	let chosen = $state('');
	let heldBack = $state.raw<(() => Promise<void>) | undefined>();

	onMount(async () => {
		try {
			overview = await loadPayerEnrollments(apiFetchWithSession, practiceId);
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : 'Failed to load Payer enrollments';
		}
	});

	async function act(payerId: string, begin?: () => Promise<PayerEnrollments>) {
		heldBack = () => act(payerId, begin);
		await save(async () => {
			await begin?.();
			overview = await sendPayerEnrollments(apiFetchWithSession, practiceId, payerId);
			onSaved();
		});
	}

	async function save(change: () => Promise<void>) {
		error = '';
		isSubmitting = true;
		try {
			await change();
		} catch (error_) {
			const message = error_ instanceof Error ? error_.message : 'Failed to save this change';
			const shown = overview?.npiCheck?.id;
			await readAgain();
			error = overview?.npiCheck && overview.npiCheck.id !== shown ? '' : message;
		} finally {
			isSubmitting = false;
		}
	}

	async function goOn(checkId: string) {
		await save(async () => {
			overview = await acceptNpiCheck(apiFetchWithSession, practiceId, checkId);
		});
		if (error === '' && !overview?.npiCheck) await heldBack?.();
	}

	async function readAgain() {
		try {
			overview = await loadPayerEnrollments(apiFetchWithSession, practiceId);
		} catch {
			return;
		}
	}

	const start = () => act(chosen, () => startPayerEnrollment(apiFetchWithSession, practiceId, chosen));
	const sendAgain = (payer: PayerEnrollmentPayer, row: PayerEnrollmentRow) =>
		act(payer.id, () => sendPayerEnrollmentAgain(apiFetchWithSession, practiceId, row.id));

	const enrolled = $derived((overview?.payers ?? []).filter((payer) => payer.enrollments.length > 0));
	const options = $derived((overview?.payers ?? []).map((payer) => ({ value: payer.id, label: payer.name })));
	const billingDetails = $derived(resolve('/practices/[practiceId]/settings/billing-details', { practiceId }));

	interface EnrollmentRow extends SummaryListRow {
		enrollment?: PayerEnrollmentRow;
	}

	const rowsOf = (payer: PayerEnrollmentPayer): EnrollmentRow[] =>
		payer.needs.map((need) => {
			const row = payer.enrollments.find((one) => one.transactionType === need.transactionType);
			return { label: transactionLabel(need.transactionType), value: row ? statusLabel(row.status) : needLabel(need), enrollment: row };
		});

	const chosenPayer = $derived(overview?.payers.find((payer) => payer.id === chosen && payer.enrollments.length === 0));
</script>

{#snippet status(row: EnrollmentRow)}
	<Text text={row.value} />
	{#if row.enrollment}
		{@const waiting = waitingLabel(row.enrollment)}
		{#if waiting}<Text text={waiting} />{/if}
		<Text text={`Since ${formatInstant(row.enrollment.since, timezone)}`} step="meta" tone="muted" />
		{#if row.enrollment.note}<Text text={row.enrollment.note} />{/if}
	{/if}
{/snippet}

<stack-l space="var(--space-related)">
	<Heading level={2} variant="card" text="Payer enrollments" />
	{#if error}
		<Notice variant="error" message={error} />
	{/if}
	{#if overview}
		{#if overview.npiCheck}
			{@const check = overview.npiCheck}
			{#key check.id}
				<NpiCheck
					{check}
					{timezone}
					{billingDetails}
					{isSubmitting}
					isFocusedOnAppear={heldBack !== undefined}
					onGoOn={() => goOn(check.id)}
				/>
			{/key}
		{/if}
		{#if overview.missing.length > 0}
			<Notice variant="warning" message="Billing details needed">
				<ul class="missing">
					{#each overview.missing as name (name)}
						<li>{name.charAt(0).toUpperCase() + name.slice(1)}</li>
					{/each}
				</ul>
				<Link href={billingDetails} label="Open Billing details" />
			</Notice>
		{/if}
		{#each enrolled as payer (payer.id)}
			<stack-l space="var(--space-related)">
				<Heading level={4} variant="card" text={payer.name} />
				<SummaryList rows={rowsOf(payer)} value={status} />
				{#if payer.enrollments.some((row) => row.status === 'draft')}
					<Button label={`Send ${payer.name} enrollment`} loading={isSubmitting} onClick={() => act(payer.id)} />
				{/if}
				{#each payer.enrollments.filter((row) => row.canSendAgain) as row (row.id)}
					<Button
						variant="secondary"
						label={`Send ${transactionLabel(row.transactionType)} again`}
						loading={isSubmitting}
						onClick={() => sendAgain(payer, row)}
					/>
				{/each}
			</stack-l>
		{/each}
		{#if overview.missing.length === 0}
			<!-- typed-work:ignore: one choice from a list. -->
			<LabeledField label="Payer to enroll with">
				{#snippet children({ id, describedBy, invalid })}
					<Select {id} {describedBy} {invalid} {options} bind:value={chosen} placeholder="Choose a payer" />
				{/snippet}
			</LabeledField>
			{#if chosenPayer}
				<SummaryList rows={rowsOf(chosenPayer)} />
			{/if}
			<Button label="Start enrollment" loading={isSubmitting} disabled={chosen === ''} onClick={start} />
		{/if}
	{:else if !error}
		<Text text="Loading Payer enrollments" />
	{/if}
</stack-l>

<style>
	@layer components {
		.missing {
			margin: 0;
			padding: 0;
			list-style: none;
			color: var(--color-on-surface);
		}
	}
</style>
