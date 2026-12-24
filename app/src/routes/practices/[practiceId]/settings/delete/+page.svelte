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
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { onSavedInPanel } from '#lib/panelContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
import { practiceExportHref } from '#lib/practiceExport.js';
	import { hasSecondFactor as checkHasSecondFactor, isOwner as checkIsOwner } from '#lib/roles.js';
	import {
		loadDeletionStatus,
		initiateDeletion,
		restorePractice,
		type DeletionStatus
	} from '#lib/practiceDeletion.js';
	import { formatInstant } from '#lib/dates.js';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import SecondFactorNeeded from '#lib/components/molecules/SecondFactorNeeded.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { LOADED_PAGE, PageRead } from '#lib/pageRead.svelte.js';
	import type { PracticeSession } from '../../+layout.js';

	const onSaved = onSavedInPanel();

	const session = $derived((page.data as { session: PracticeSession }).session);
	let isOwner = $derived(checkIsOwner(session));
	// #1532: starting deletion is one of the five acts the BFF refuses
	// without a second factor. Restoring is not one of them.
	// `hasSecondFactor` (#lib/roles.ts) holds the rule for a session that
	// says nothing.
	const hasSecondFactor = $derived(checkHasSecondFactor(session));

	const statusRead = new PageRead<DeletionStatus>();
	const status = $derived(statusRead.value);
	const LOAD_FAILURE = 'Failed to load this setting';
	let actionError = $state('');
	let successNotice = $state('');
	let isConfirmOpen = $state(false);
	let isSubmitting = $state(false);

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

	async function handleConfirmDelete() {
		actionError = '';
		try {
			await initiateDeletion(apiFetchWithSession, page.params.practiceId!);
			onSaved();
			successNotice = '';
			await reloadStatus();
		} catch (error_) {
			actionError = error_ instanceof Error ? error_.message : 'Failed to start deletion';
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
			actionError = error_ instanceof Error ? error_.message : 'Failed to restore this Practice';
		} finally {
			isSubmitting = false;
		}
	}

	// ADR-0031's own wording: what is destroyed, what survives, and the
	// window before either happens. Names two of DoulaCloud's own
	// business records -- the Credit ledger and the Stripe Connect
	// account -- as kept, the plain-language stand-ins for the full
	// AC #4 list (which also includes Stripe webhook events, too far
	// into implementation detail for an Owner-facing confirmation to
	// name by that word). They are DoulaCloud's own obligation to
	// retain, not the Practice's to delete out from under.
	let deleteConsequence = $derived(
		`This starts a 30-day countdown to delete ${session.practiceName}. During it, no Staff member or Client can sign in to this Practice, except that any Owner can return here to restore it. If the countdown finishes, every Client's personal data is erased the same way a single Client's own erasure works, any unspent Credit balance is forfeited, and this cannot be undone. DoulaCloud's own billing records (the Credit ledger, the Stripe Connect account and its payouts) are kept regardless.`
	);

	// #288: a download the browser fetches on its own, so the BFF's own
	// address, as the Settings index draws it.
	const exportHref = $derived(practiceExportHref(page.params.practiceId!));

	// A non-Owner has nothing further to read: her page is loaded as it is.
	const read = $derived(isOwner ? statusRead.frame('Loading this setting') : LOADED_PAGE);
</script>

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
			Fitts's Law row). The export is a download the BFF refuses
			without a second factor, so the link is drawn only with one;
			without one, the notice below says what deleting needs.
		-->
		<WarningText
			message="Deleting starts a 30-day countdown. After it, every Client's personal details are erased and cannot be recovered."
		/>
		{#if hasSecondFactor}
			<Link href={exportHref} label="Download this Practice's data first" />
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
		{:else if !status.hasUnsettledInvoices && hasSecondFactor}
			<Button
				label="Delete this Practice"
				variant="destructive"
				onClick={() => (isConfirmOpen = true)}
			/>
		{/if}
	{/if}
{/snippet}

<FormPage title="Delete this Practice" {intro} fieldsets={[{ content: body }]} {actions} {read} />

<ConfirmDialog
	bind:open={isConfirmOpen}
	title={`Delete ${session.practiceName}`}
	consequence={deleteConsequence}
	confirmLabel="Delete this Practice"
	error={actionError}
	onConfirm={handleConfirmDelete}
/>
