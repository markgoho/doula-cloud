<script lang="ts">
	import { keepsAnswers } from '#lib/components/keepsTyped.svelte.js';
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { page } from '#lib/appState.svelte.js';
	import { isErased } from '#lib/clientStanding.js';
	import { loadContract } from '#lib/contract.js';
	import { FormSubmission, orThrownMessage, type FormError } from '#lib/formSubmission.svelte.js';
	import {
		MEDICAID_REFUSAL,
		billingModeOptions,
		cardPaymentsRefusal,
		cardPaymentsWait,
		formatAmount,
		loadBillingMode,
		loadInvoices,
		loadMedicaidBlock,
		raiseBlock,
		unbillableContractMessage,
		type BillingMode,
		type RaiseBlock
	} from '#lib/invoice.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import {
		MAX_SCHEDULE_PARTS,
		MIN_SCHEDULE_PARTS,
		blankPart,
		equalParts,
		heldSchedule,
		holdSchedule,
		partFieldId,
		scheduleDueDate,
		scheduleErrors,
		scheduleTotal,
		type SchedulePart
	} from '#lib/paymentSchedule.js';
	import { centsToDollars } from '#lib/rates.js';
	import { isOwner, isOwnerOrAdmin } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import { wayTo } from '#lib/components/atoms/Notice.types.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import SchedulePartFields from './SchedulePartFields.svelte';
	import type { PracticeSession } from '../../../+layout.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	interface Billing {
		leftCents: number;
		billingMode: BillingMode | undefined;
		contractStatus: string;
		block: RaiseBlock | undefined;
	}

	const TITLE = 'Set up a payment schedule';
	const COUNT_ID = 'schedule-count';
	const MODE_NAME = 'schedule-billing-mode';

	const read = new PageRead<Billing>();
	const submission = new FormSubmission();

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	const reader = $derived({ isOwner: isOwner(session), isOwnerOrAdmin: isOwnerOrAdmin(session) });
	const invoicesHref = $derived(`${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })}#invoices`);
	const settingsHref = $derived(resolve('/practices/[practiceId]/settings/payments', { practiceId }));
	const checkHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]/payment-schedule/check', { practiceId, engagementId }));
	const dueDate = $derived(scheduleDueDate(data));

	let parts = $state<SchedulePart[]>([blankPart(), blankPart()]);
	let chosenMode = $state<BillingMode | undefined>();
	let count = $state('');
	let countError = $state('');
	let filled = $state('');

	const leftCents = $derived(read.value?.leftCents ?? 0);
	const afterCents = $derived(leftCents - scheduleTotal(parts));

	onMount(() => {
		if (!reader.isOwnerOrAdmin) return;
		const draft = heldSchedule(engagementId);
		if (draft) {
			parts = draft.parts.map((part) => ({ ...part }));
			chosenMode = draft.billingMode;
		}
		return read.load(async () => {
			const [{ billing }, contract, billingMode, medicaid] = await Promise.all([
				loadInvoices(apiFetchWithSession, practiceId, engagementId),
				loadContract(apiFetchWithSession, practiceId, engagementId),
				loadBillingMode(apiFetchWithSession, practiceId),
				loadMedicaidBlock(apiFetchWithSession, practiceId, engagementId)
			]);
			const contractStatus = contract?.status ?? '';
			const left = billing?.unbilledCents ?? 0;
			return {
				leftCents: left,
				billingMode,
				contractStatus,
				block: raiseBlock({
					isRefused: isErased({ standing: data.clientStanding }),
					contractStatus,
					isMedicaidBlocked: medicaid.blocked,
					isNothingLeftToBill: left === 0,
					billingMode,
					clientsCanPay: data.clientsCanPay
				})
			};
		}, 'We could not load what is left to bill.');
	});

	keepsAnswers('payment-schedule', () => (reader.isOwnerOrAdmin ? { parts, chosenMode, count } : undefined), (kept) => {
		({ parts, chosenMode, count } = kept);
	});

	$effect(() => {
		if (read.value && page.url.hash) document.querySelector<HTMLElement>(`#${CSS.escape(page.url.hash.slice(1))}`)?.focus();
	});

	const waitWords = $derived(cardPaymentsWait(reader));
	const blockMessage = $derived.by(() => {
		if (!read.value?.block) return '';
		const messages: Record<RaiseBlock, string> = {
			refusal: 'This Client was erased, so no Invoice can be created.',
			unbillable: unbillableContractMessage(read.value.contractStatus),
			medicaid: MEDICAID_REFUSAL,
			nothing: 'Nothing is left to bill on this Contract.',
			'cannot-pay': waitWords.message
		};
		return messages[read.value.block];
	});

	function fillEqualParts() {
		filled = '';
		const wanted = Number(count);
		if (!Number.isSafeInteger(wanted) || wanted < MIN_SCHEDULE_PARTS || wanted > MAX_SCHEDULE_PARTS) {
			countError = `Enter a number from ${MIN_SCHEDULE_PARTS} to ${MAX_SCHEDULE_PARTS}`;
			return;
		}
		countError = '';
		submission.errors = [];
		parts = equalParts(leftCents, wanted).map((cents, index) => ({ ...(parts[index] ?? blankPart()), amount: centsToDollars(cents) }));
		filled = `${wanted} equal Invoices filled in.`;
	}

	async function focusPart(index: number) {
		await tick();
		document.querySelector<HTMLElement>(`#${partFieldId(index, 'amount')}`)?.focus();
	}

	async function addPart() {
		filled = '';
		parts.push(blankPart());
		await focusPart(parts.length - 1);
	}

	async function removePart(index: number) {
		filled = '';
		submission.errors = [];
		parts.splice(index, 1);
		await focusPart(Math.min(index, parts.length - 1));
	}

	function modeErrors(): FormError[] {
		if (read.value?.billingMode !== undefined) return [];
		if (chosenMode === undefined) {
			return [{ message: 'Select how this Practice bills Clients', targetId: radioFieldId(MODE_NAME, 'stripe') }];
		}
		return chosenMode === 'stripe' && !data.clientsCanPay ? [{ message: cardPaymentsRefusal(reader), href: settingsHref }] : [];
	}

	async function review(event: SubmitEvent) {
		event.preventDefault();
		filled = '';
		await submission.run(async () => {
			const today = dayIn(new Date(), session.timezone);
			const errors = [...modeErrors(), ...scheduleErrors(parts, { leftCents, today, dueDate })];
			if (errors.length > 0) return errors;
			holdSchedule({ engagementId, parts: $state.snapshot(parts), leftCents, billingMode: chosenMode });
			await goto(checkHref);
		}, orThrownMessage);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet notAllowed()}
	<Notice variant="info" message="Only a Practice Owner or Admin can set up a payment schedule." />
{/snippet}

{#snippet blocked()}
	<Notice
		variant="info"
		message={blockMessage}
		link={wayTo(read.value?.block === 'cannot-pay' ? waitWords.linkLabel : undefined, settingsHref)}
	/>
{/snippet}

{#snippet split()}
	<RecordFacts
		facts={[
			{ label: 'Left to bill', value: formatAmount(leftCents) },
			{ label: 'In this schedule', value: formatAmount(leftCents - afterCents) },
			{ label: 'Not in it', value: formatAmount(afterCents), tone: afterCents < 0 ? 'overdue' : undefined }
		]}
		isPacked
	/>
	{#if read.value?.billingMode === undefined}
		<RadioGroup
			legend="How does this Practice bill Clients?"
			hint="You answer this one time. A Practice Owner can change it later in Settings."
			name={MODE_NAME}
			options={billingModeOptions({ clientsCanPay: data.clientsCanPay, isOwner: reader.isOwner })}
			value={chosenMode}
			onChange={(value) => (chosenMode = value)}
			error={submission.errorFor(radioFieldId(MODE_NAME, 'stripe'))}
		/>
	{/if}
	<LabeledField id={COUNT_ID} label="Number of equal Invoices (optional)" hint="From {MIN_SCHEDULE_PARTS} to {MAX_SCHEDULE_PARTS}. You can change each amount after." error={countError || undefined} width={2}>
		{#snippet children({ id, describedBy, invalid, width })}
			<cluster-l space="var(--space-3)" align="center">
				<TextInput {id} {describedBy} {invalid} {width} inputmode="numeric" value={count} onInput={(value) => (count = value)} />
				<Button label="Fill in equal amounts" variant="secondary" onClick={fillEqualParts} />
			</cluster-l>
		{/snippet}
	</LabeledField>
	{#if filled}
		<Notice variant="status" message={filled} />
	{/if}
{/snippet}

{#snippet invoices()}
	{#each parts as _, index (index)}
		<SchedulePartFields
			bind:part={() => parts[index]!, (next) => (parts[index] = next)}
			{index}
			{dueDate}
			errorFor={(fieldId) => submission.errorFor(fieldId)}
			onRemove={parts.length > MIN_SCHEDULE_PARTS ? () => removePart(index) : undefined}
		/>
	{/each}
	{#if parts.length < MAX_SCHEDULE_PARTS}
		<div><Button label="Add an Invoice" variant="secondary" onClick={addPart} /></div>
	{/if}
{/snippet}

{#snippet actions()}
	<Button label="Review the schedule" type="submit" loading={submission.isSubmitting} />
{/snippet}

{#if !reader.isOwnerOrAdmin}
	<FormPage title={TITLE} backHref={invoicesHref} backLabel={data.clientName} fieldsets={[{ content: notAllowed }]} />
{:else if read.value?.block}
	<FormPage title={TITLE} backHref={invoicesHref} backLabel={data.clientName} fieldsets={[{ content: blocked }]} />
{:else}
	<!-- typed-work:ignore: `keepsAnswers` keeps the parts, which a person adds and removes. -->
	<!-- stacked-form:ignore: this form wraps a Template, which stacks its own fieldsets and actions; the <form> puts the submit button inside the form that owns the fields. -->
	<form onsubmit={review} novalidate>
		<FormPage
			title={TITLE}
			backHref={invoicesHref}
			backLabel={data.clientName}
			read={read.frame('Loading what is left to bill')}
			fieldsets={[{ content: split }, { content: invoices }]}
			errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
			{actions}
		/>
	</form>
{/if}
