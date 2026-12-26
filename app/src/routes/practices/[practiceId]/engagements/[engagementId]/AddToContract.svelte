<script lang="ts">
	import type { Snippet } from 'svelte';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { ContractMoved, addedCareWords, waitingHours, type AskedCare } from '#lib/addedHours.js';
	import { formatInstantThisYear } from '#lib/dates.js';
	import { isFormErrors, SERVICE_PROBLEM, type FormError } from '#lib/formErrors.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import { formatAmount } from '#lib/invoice.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import type { AddingProperties } from './AddToContract.types.js';

	/*
	 * Care added to a signed Contract (#4284, ADR-0090), around what the
	 * Contract holds: the part waiting for the Client above it, and the way to
	 * add one below. What the form asks is the caller's.
	 */
	interface Properties extends AddingProperties {
		/**
		Whether what waits is shown and more is offered here at all.
		*/
		isHere: boolean;
		label: string;
		heading: string;
		keeps: string;
		withdrawnWords: string;
		asked: AskedCare | FormError[];
		fieldIds: Record<string, string>;
		fields: Snippet<[FormError[]]>;
		rows: { label: string; value: string }[];
		/**
		Readies the form before it opens.
		*/
		onOpen: () => void | Promise<void>;
	}

	let { section, clientName, firstName, timeZone, canAdd, isHere, label, heading, keeps, withdrawnWords, asked, fieldIds, fields, rows, onOpen, children }: Properties = $props();

	const acted = actStatus();
	const submission = new FormSubmission();
	let isAdding = $state(false);
	let isOpening = $state(false);
	let isWithdrawing = $state(false);
	let refusal = $state('');

	const waiting = $derived(isHere ? waitingHours(section.contract) : undefined);
	const isOffered = $derived(isHere && canAdd && section.canDecide && !waiting);

	async function open() {
		acted.clear();
		refusal = '';
		submission.errors = [];
		isOpening = true;
		await onOpen();
		isOpening = false;
		isAdding = true;
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			if (isFormErrors(asked)) return asked;
			try {
				await section.addHours(asked);
			} catch (error_) {
				if (error_ instanceof ContractMoved || !waitingHours(section.contract)) throw error_;
				isAdding = false;
				refusal = error_ instanceof Error ? error_.message : SERVICE_PROBLEM;
				return;
			}
			isAdding = false;
			acted.say(`Sent to ${clientName}`);
		}, orThrownErrors(fieldIds));
	}

	async function withdraw(id: string) {
		acted.clear();
		refusal = '';
		isWithdrawing = true;
		try {
			await section.withdrawHours(id);
			acted.say(withdrawnWords);
		} catch (error_) {
			refusal = error_ instanceof Error ? error_.message : SERVICE_PROBLEM;
		} finally {
			isWithdrawing = false;
		}
	}
</script>

{#if acted.message}
	<Notice variant="status" message={acted.message} isFocusedOnAppear />
{/if}
{#if refusal}
	<Notice variant="error" message={refusal} isFocusedOnAppear />
{/if}

{#if waiting}
	{#snippet foot()}
		<Button label="Withdraw" ariaLabel="Withdraw {addedCareWords(waiting)}" variant="secondary" size="sm" onClick={() => withdraw(waiting.id)} loading={isWithdrawing} />
	{/snippet}
	<StatusCardList>
		<StatusCard
			hue="warning"
			icon="clock-counter-clockwise"
			status="Waiting for {clientName}"
			title={addedCareWords(waiting)}
			figure={waiting.amountCents === undefined ? undefined : formatAmount(waiting.amountCents)}
			foot={section.canDecide ? foot : undefined}
		>
			<span>Sent {formatInstantThisYear(waiting.added.at, timeZone)} by {waiting.added.by}</span>
		</StatusCard>
	</StatusCardList>
{/if}

<stack-l space="var(--space-4)">
	{@render children()}
	{#if isOffered}
		<cluster-l space="var(--space-3)">
			<Button {label} icon="plus" variant="secondary" onClick={open} loading={isOpening} />
		</cluster-l>
	{/if}
</stack-l>

<Drawer bind:open={isAdding} {heading} description={clientName} initialFocus="first-field">
	{#if isAdding}
		<StackedForm onSubmit={send} onCancel={() => (isAdding = false)} {keeps}>
			{#if submission.errors.length > 0}
				<ErrorSummary errors={submission.errors} />
			{/if}
			{@render fields(submission.errors)}
			<div aria-live="polite">
				<SummaryList {rows} isCompact />
			</div>
			<FormActions>
				<Button label="Send to {firstName}" type="submit" loading={submission.isSubmitting} />
				<Button label="Cancel" variant="secondary" onClick={() => (isAdding = false)} />
			</FormActions>
		</StackedForm>
	{/if}
</Drawer>
