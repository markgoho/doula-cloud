<script lang="ts">
	/*
	 * #871: a Practice deleting itself. ADR-0031 is the rule this screen
	 * follows -- redact in place, a 30-day restore window, cascade every
	 * Client's own erasure at day 30, forfeit any unspent Credit balance.
	 *
	 * Shaped like settings/mfa/+page.svelte: an Owner-only FormPage that
	 * loads its own status and gates the one consequential action behind
	 * ConfirmDialog. Unlike that screen, the two states (nothing pending,
	 * a window open) are different enough to read as two bodies rather
	 * than one toggle -- restoring is deliberately not behind a
	 * ConfirmDialog of its own, the same reasoning "stop requiring MFA"
	 * sends nothing to confirm: it undoes the destructive act rather than
	 * committing to it.
	 *
	 * Starting waits for an archive nothing has changed since (#1462). The
	 * archive is a download the browser makes by itself, so this page never
	 * hears that it finished: pressing Delete reads the status again, and
	 * only then opens the dialog or says what is still to do.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { practiceExportHref } from '#lib/practiceExport.js';
	import { hasMedicaidBilling } from '#lib/medicaidBilling.js';
	import { hasSecondFactor as checkHasSecondFactor, isOwner as checkIsOwner } from '#lib/roles.js';
	import {
		loadDeletionStatus,
		initiateDeletion,
		restorePractice,
		type DeletionStatus
	} from '#lib/practiceDeletion.js';
	import { formatInstant } from '#lib/dates.js';
	import { errorsFromCause, RefusalError, type FormError } from '#lib/formErrors.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import SecondFactorNeeded from '#lib/components/molecules/SecondFactorNeeded.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { LOADED_PAGE, PageRead } from '#lib/pageRead.svelte.js';
	import type { PracticeSession } from '../../+layout.js';

	const onSaved = onSettingSaved();

	const session = $derived((page.data as { session: PracticeSession }).session);
	let isOwner = $derived(checkIsOwner(session));
	// #1532: starting deletion is one of the five acts the BFF refuses
	// without a second factor. Restoring is not one of them.
	// `hasSecondFactor` (#lib/roles.ts) holds the rule for a session that
	// says nothing.
	const hasSecondFactor = $derived(checkHasSecondFactor(session));

	// With Medicaid billing off (#4608) there are no Claim records to name.
	const isBillingOn = $derived(hasMedicaidBilling(session));

	const statusRead = new PageRead<DeletionStatus>();
	const status = $derived(statusRead.value);
	const LOAD_FAILURE = "We couldn't load this setting.";
	let actionError = $state('');
	let successNotice = $state('');
	let isConfirmOpen = $state(false);
	let isSubmitting = $state(false);
	let isChecking = $state(false);
	const movingToId = 'practice-delete-moving-to';
	let movingTo = $state('');
	let refusals = $state<FormError[]>([]);

	onMount(async () => {
		if (isOwner) {
			await statusRead.load(readStatus, LOAD_FAILURE);
		}
	});

	function readStatus(): Promise<DeletionStatus> {
		return loadDeletionStatus(apiFetchWithSession, page.params.practiceId!);
	}

	// A re-read in place after an act that went through: if it fails, the
	// page and its notice stay, and the failure is said beside them.
	function reloadStatus(): Promise<boolean> {
		return statusRead.refresh(readStatus, LOAD_FAILURE);
	}

	// Where the way to fix it is on this page, the refusal belongs to the
	// page's own summary, not to the dialog in front of it (#1082).
	function isFixedOnThePage(cause: unknown): boolean {
		return cause instanceof RefusalError && (cause.code === 'EXPORT_REQUIRED' || cause.details?.movingTo !== undefined);
	}

	async function handleAskToDelete() {
		actionError = '';
		refusals = [];
		isChecking = true;
		const isRead = await reloadStatus();
		isChecking = false;
		if (!isRead) return;
		if (status!.needsExport) refusals = [{ message: EXPORT_FIRST, href: exportHref }];
		else if (!status!.hasUnsettledInvoices) isConfirmOpen = true;
	}

	async function handleConfirmDelete() {
		actionError = '';
		try {
			await initiateDeletion(apiFetchWithSession, page.params.practiceId!, movingTo);
			movingTo = '';
			onSaved();
			successNotice = '';
			await reloadStatus();
		} catch (error_) {
			if (isFixedOnThePage(error_)) {
				const [refusal] = errorsFromCause(error_, { movingTo: movingToId });
				refusals = [refusal!.targetId ? refusal! : { ...refusal!, href: exportHref }];
				await reloadStatus();
				return;
			}
			actionError = error_ instanceof Error ? error_.message : "We couldn't start the deletion. Try again.";
			throw error_;
		}
	}

	async function handleRestore() {
		actionError = '';
		isSubmitting = true;
		try {
			await restorePractice(apiFetchWithSession, page.params.practiceId!);
			successNotice = 'This Practice has been restored.';
			await reloadStatus();
		} catch (error_) {
			actionError = error_ instanceof Error ? error_.message : "We couldn't restore this Practice. Try again.";
		} finally {
			isSubmitting = false;
		}
	}

	// #4623: the Privacy Policy and this screen say the same thing about
	// what a Deletion leaves. ADR-0031 lists it; practicedeletion/outbox.go
	// does it, and erases what was held for a Medicaid Claim with the rest.
	// A covered Practice's records of care are erased too (#4696).
	const isCareErased = $derived(status?.erasesRecordsOfCare === true);
	const hasClaimRecords = $derived(isBillingOn || isCareErased);
	const afterDeletion = $derived([
		{
			label: 'Erased',
			value: "Every Client's name, contact details, address, date of birth, answers to your questions and the notes on the Client's page"
		},
		...(isCareErased
			? [
					{
						label: 'Records of care',
						value: 'Erased. Visits and Visit notes, plans, Messages and files, and the words and signed copies of Contracts.'
					}
				]
			: []),
		...(hasClaimRecords
			? [
					{
						label: 'Medicaid Claim records',
						value: 'Erased. The law requires your Practice to keep these, so download them first.'
					}
				]
			: []),
		{
			label: 'Stays with DoulaCloud',
			value: isCareErased
				? 'The amounts and dates of Contracts, Invoices and Payments, your Credits, and who did what and when'
				: 'Visits and Visit notes, plans, Messages and files, Contracts, Invoices and Payments, as they were written, even where they name a Client'
		},
		{ label: 'Who can open what stays', value: 'Nobody at this Practice' }
	]);

	// ADR-0031: the confirmation says what is destroyed, what survives, and
	// the window before either happens. DoulaCloud's own business records are
	// in it because they are not the Practice's to delete.
	let deleteConsequence = $derived(
		`This starts a 30-day countdown to delete ${session.practiceName}. Nobody can use this Practice during it, but any Owner can come back here to restore it. After it, every Client's personal details${isCareErased ? ", this Practice's records of care" : ''}${hasClaimRecords ? ', everything kept for Medicaid Claims' : ''} and any unspent Credits are gone for good. ${isCareErased ? 'The amounts and dates of its Contracts, Invoices and Payments' : "The rest of this Practice's records"} and DoulaCloud's own billing records stay with DoulaCloud, and nobody at this Practice can open them.`
	);

	// #288: a download the browser fetches on its own, so the BFF's own
	// address, as the Settings index draws it.
	const exportHref = $derived(practiceExportHref(page.params.practiceId!));

	const EXPORT_FIRST = "Download this Practice's data, then delete it. A download only counts until something here changes.";

	const canStart = $derived(isOwner && status !== undefined && !status.pending && !status.hasUnsettledInvoices && hasSecondFactor);

	// A non-Owner has nothing further to read: her page is loaded as it is.
	const read = $derived(isOwner ? statusRead.frame('Loading this setting') : LOADED_PAGE);
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={refusals} />
{/snippet}

{#snippet intro()}
	{#if !isOwner}
		<!-- Notice renders in body below; intro stays generic here. -->
	{:else if status?.pending}
		<Badge label="Deletion pending" variant="accent" />
	{/if}
{/snippet}

{#snippet body()}
	{#if isOwner && !status?.pending}
		<!--
			#2029: the consequence before the button, GOV.UK's Warning text,
			and what can be taken first. The confirm dialog says it again in
			full; a destructive act is never offered bare (the brief's
			Fitts's Law row). Deleting waits for the export (#1462), which is a
			download the BFF refuses without a second factor, so the link is drawn only with one;
			without one, the notice below says what deleting needs.
		-->
		<WarningText
			message="Deleting starts a 30-day countdown. After it, what's erased can't be recovered and what stays can't be opened."
		/>
		<SummaryList rows={afterDeletion} />
		{#if canStart && status!.needsExport}
			<Notice variant="info" message={EXPORT_FIRST} link={{ href: exportHref, label: "Download this Practice's data" }} />
		{:else if hasSecondFactor}
			<Link href={exportHref} label="Download this Practice's data" />
		{/if}
	{/if}
	{#if !isOwner}
		{#if session.pendingDeletion}
			<Notice
				variant="info"
				message="This Practice is scheduled for deletion. Only an Owner can restore it."
			/>
		{:else}
			<Notice variant="info" message="Only a Practice Owner can view or change this setting." />
		{/if}
	{:else if status?.pending}
		<Notice
			variant="warning"
			message={`This Practice is scheduled to be deleted on ${formatInstant(status.finalizeAt!, session.timezone)}. Restore it before then to keep it.`}
		/>
		<Text text="You can download this Practice's data before a deletion starts or after you restore it, not in between." />
	{:else if status?.hasUnsettledInvoices}
		<Notice
			variant="info"
			message="This Practice has an unsettled Invoice, so it can't be deleted yet. Settle or void it first."
			link={{ href: resolve('/practices/[practiceId]/invoices', { practiceId: page.params.practiceId! }), label: 'Open Invoices' }}
		/>
	{:else if status && !hasSecondFactor}
		<SecondFactorNeeded
			message="You need two-factor authentication before you can delete this Practice."
			returnTo={page.url.pathname}
		/>
	{/if}
	{#if canStart}
		<LabeledField id={movingToId} label="What are you moving to? (optional)" error={refusals.find((refusal) => refusal.targetId === movingToId)?.message}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} value={movingTo} onInput={(value) => (movingTo = value)} />
			{/snippet}
		</LabeledField>
	{/if}
	{#if successNotice}
		<Notice variant="status" message={successNotice} />
	{/if}
	{#if statusRead.refreshError}
		<Notice variant="error" message={statusRead.refreshError} />
	{/if}
	{#if actionError && !isConfirmOpen}
		<!-- Delete's own failure renders inside ConfirmDialog while it is
		     open (#804); this is Restore's, which has no dialog to gate it. -->
		<Notice variant="error" message={actionError} />
	{/if}
{/snippet}

{#snippet actions()}
	{#if isOwner && status}
		{#if status.pending}
			<Button label="Restore this Practice" loading={isSubmitting} onClick={handleRestore} />
		{:else if canStart}
			<Button label="Delete this Practice" variant="destructive" loading={isChecking} onClick={handleAskToDelete} />
		{/if}
	{/if}
{/snippet}

<FormPage title="Delete this Practice" errorSummary={refusals.length > 0 ? errorSummary : undefined} {intro} fieldsets={[{ content: body }]} {actions} {read} />

<ConfirmDialog
	bind:open={isConfirmOpen}
	title={`Delete ${session.practiceName}`}
	consequence={deleteConsequence}
	confirmLabel="Delete this Practice"
	error={actionError}
	onConfirm={handleConfirmDelete}
/>
