<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { page } from '#lib/appState.svelte.js';
	import { whyNotEmailed } from '#lib/clientEmail.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { billingModeOptions, formatAmount, raiseInvoiceWords } from '#lib/invoice.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import {
		createPaymentSchedule,
		dropSchedule,
		heldSchedule,
		partFieldId,
		scheduleDueDate,
		scheduleRefusals,
		scheduledInvoices,
		scheduledInvoiceText,
		whatTheClientGets
	} from '#lib/paymentSchedule.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import CheckAnswers, { type AnswerSection } from '#lib/components/templates/CheckAnswers.svelte';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const submission = new FormSubmission();
	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const partsHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]/payment-schedule', { practiceId, engagementId }));
	const invoicesHref = $derived(`${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })}#invoices`);
	const notEmailed = $derived(whyNotEmailed(data));
	const draft = $derived(heldSchedule(engagementId));
	const invoices = $derived(draft ? scheduledInvoices(draft.parts, scheduleDueDate(data)) : []);
	const totalCents = $derived(invoices.reduce((sum, invoice) => sum + invoice.amountCents, 0));

	$effect(() => {
		if (!draft) void goto(partsHref, { replaceState: true });
	});

	const sections = $derived.by<AnswerSection[]>(() => {
		if (!draft) return [];
		const mode = billingModeOptions({ clientsCanPay: data.clientsCanPay, isOwner: false }).find((option) => option.value === draft.billingMode);
		return [
			{
				answers: [
					...invoices.map((invoice, index) => ({
						label: `Invoice ${index + 1}`,
						value: scheduledInvoiceText(invoice),
						changeHref: `${partsHref}#${partFieldId(index, 'amount')}`,
						changes: `Invoice ${index + 1}`
					})),
					{
						label: 'Total',
						value: `${formatAmount(totalCents)}, ${formatAmount(draft.leftCents - totalCents)} left to bill`,
						changeHref: partsHref,
						changes: 'the total'
					},
					...(mode ? [{ label: 'Billing', value: mode.label.replace(/\.$/, ''), changeHref: partsHref, changes: 'how this Practice bills Clients' }] : [])
				]
			}
		];
	});

	async function create() {
		await submission.run(
			async () => {
				const created = await createPaymentSchedule(apiFetchWithSession, practiceId, engagementId, invoices, draft?.billingMode);
				await gotoWithOutcome(invoicesHref, raiseInvoiceWords(data.clientName, notEmailed, `${created.length} Invoices`).done);
				dropSchedule();
			},
			(cause) => scheduleRefusals(cause, partsHref)
		);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#if draft}
	<CheckAnswers
		journey="payment schedule"
		steps={[]}
		cancelHref={partsHref}
		title="Check the payment schedule"
		caption={data.clientDisplayName}
		{sections}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	>
		{#snippet declaration()}
			<Heading level={2} variant="section" text="What {data.clientName} gets" />
			<SummaryList rows={whatTheClientGets(data, invoices.length)} />
		{/snippet}
		{#snippet actions()}
			<Button label="{raiseInvoiceWords(data.clientName, notEmailed).verb} {invoices.length} Invoices" loading={submission.isSubmitting} onClick={create} />
		{/snippet}
	</CheckAnswers>
{/if}
