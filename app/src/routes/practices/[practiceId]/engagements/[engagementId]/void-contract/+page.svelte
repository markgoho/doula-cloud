<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { page } from '#lib/appState.svelte.js';
	import type { ContractInvoice } from '#lib/bff.generated.js';
	import { InvoicesChangedRefusal, loadContract, voidContract, type Contract } from '#lib/contract.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { FormSubmission, orThrownMessage, type FormError } from '#lib/formSubmission.svelte.js';
	import { formatAmount, invoiceStatusLabel, PAYMENT_ON_ITS_WAY_STATUS } from '#lib/invoice.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import { VOID_CONSEQUENCE_WITH_INVOICES } from '#lib/components/molecules/ContractStatus.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../../+layout.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const TITLE = 'Void this Contract';
	const NAME = 'void-invoices';

	const read = new PageRead<Contract | undefined>();
	// jscpd:ignore-start -- each page names its own Engagement, reader and way back
	const submission = new FormSubmission();

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	// jscpd:ignore-end
	const canVoid = $derived(isOwnerOrAdmin(session));
	const contractHref = $derived(`${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })}#contract`);

	let chosen = $state<string[]>([]);

	const openInvoices = $derived(read.value?.openInvoices ?? []);
	const voidable = $derived(openInvoices.filter((invoice) => !invoice.paymentProcessing));
	const onTheirWay = $derived(openInvoices.filter((invoice) => invoice.paymentProcessing));
	const toVoid = $derived(openInvoices.filter((invoice) => chosen.includes(invoice.id)));
	const staysOwed = $derived(openInvoices.filter((invoice) => !chosen.includes(invoice.id)));

	const amountAndDay = (invoice: ContractInvoice) =>
		`${formatAmount(invoice.amountCents)}, due ${formatCalendarDayNear(invoice.dueOn, session.timezone)}`;
	const countOf = (count: number) => `${count} ${count === 1 ? 'Invoice' : 'Invoices'}`;

	const totalOf = (invoices: ContractInvoice[]) =>
		invoices.length === 0
			? 'Nothing'
			: `${countOf(invoices.length)}, ${formatAmount(invoices.reduce((sum, invoice) => sum + invoice.amountCents, 0))}`;

	onMount(() => {
		if (!canVoid) return;
		return read.load(() => loadContract(apiFetchWithSession, practiceId, engagementId), "We couldn't load the Contract.");
	});

	function refusedFor({ message, conflict }: InvoicesChangedRefusal): FormError[] {
		read.set({ ...read.value!, openInvoices: conflict.openInvoices });
		chosen = chosen.filter((id) => voidable.some((invoice) => invoice.id === id));
		return [
			{ message },
			...conflict.changed.map((invoice) => ({
				message: `${invoice.reference}: ${invoice.paymentProcessing ? PAYMENT_ON_ITS_WAY_STATUS : `Already ${invoiceStatusLabel(invoice.status).toLowerCase()}`}`
			}))
		];
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(
			async () => {
				await voidContract(apiFetchWithSession, practiceId, engagementId, chosen);
				const voided = chosen.length > 0 ? `Contract and ${countOf(chosen.length)} are void.` : 'Contract is void.';
				await gotoWithOutcome(contractHref, `${data.clientDisplayName}’s ${voided}`);
			},
			(cause) => (cause instanceof InvoicesChangedRefusal ? refusedFor(cause) : orThrownMessage(cause))
		);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet notAllowed()}
	<Notice variant="info" message="Only a Practice Owner or Admin can void a Contract." />
{/snippet}

{#snippet notSigned()}
	<Notice variant="info" message={read.value?.status === 'voided' ? 'This Contract is void.' : 'Only a signed Contract can be voided.'} />
{/snippet}

{#snippet invoices()}
	<Text text={VOID_CONSEQUENCE_WITH_INVOICES} />
	{#if voidable.length > 0}
		<CheckboxGroup
			legend="Invoices to void too"
			name={NAME}
			options={voidable.map((invoice) => ({ value: invoice.id, label: invoice.reference, description: amountAndDay(invoice) }))}
			value={chosen}
			onChange={(value) => (chosen = value)}
		/>
	{/if}
	{#if openInvoices.length > 0}
		<RecordFacts
			facts={[
				...onTheirWay.map((invoice) => ({ label: invoice.reference, value: amountAndDay(invoice), more: PAYMENT_ON_ITS_WAY_STATUS })),
				...(toVoid.length > 0 ? [{ label: 'To void', value: totalOf(toVoid) }] : []),
				{ label: 'Stays owed', value: totalOf(staysOwed) }
			]}
			isPacked
		/>
	{/if}
{/snippet}

{#snippet actions()}
	<Button label={TITLE} type="submit" variant="destructive" loading={submission.isSubmitting} />
{/snippet}

{#if !canVoid}
	<FormPage title={TITLE} backHref={contractHref} backLabel={data.clientName} fieldsets={[{ content: notAllowed }]} />
{:else if read.isLoaded && read.value?.status !== 'signed'}
	<FormPage title={TITLE} backHref={contractHref} backLabel={data.clientName} fieldsets={[{ content: notSigned }]} />
{:else}
	<!-- stacked-form:ignore: this form wraps a Template, which stacks its own fieldsets and actions; the <form> puts the submit button inside the form that owns the fields. -->
	<form onsubmit={submit} novalidate {@attach keepsTyped(() => `void-contract:${engagementId}`)}>
		<FormPage
			title={TITLE}
			cancelHref={contractHref}
			backLabel={data.clientName}
			read={read.frame('Loading the Contract')}
			fieldsets={[{ content: invoices }]}
			errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
			{actions}
		/>
	</form>
{/if}
