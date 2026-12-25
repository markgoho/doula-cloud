<script lang="ts">
	/*
	 * Claims (#3465, spec #3461): where an Owner lets DoulaCloud bill
	 * an insurer for the Practice. It opens with the one thing every later
	 * step waits on: the Owner accepts the business associate agreement and,
	 * in the same act, consents to the clearinghouse signing enrollment
	 * forms. Payer enrollments and the doulas-by-programs grid join as
	 * further sections in `fieldsets` below the agreement (#3469, #3471);
	 * none is drawn here.
	 *
	 * Only an Owner accepts or withdraws, so an Admin reads the state and is
	 * told so, and is drawn no button, never a disabled one (ADR-0055); the
	 * BFF refuses the press whatever the screen draws. A Doula reads nothing:
	 * the settings are not hers, and the BFF refuses her read.
	 *
	 * A cash-only Practice meets none of this outside this page: nothing else
	 * in the app mentions it until an Owner comes here.
	 *
	 * With Medicaid billing off (#4608) this is the one page that says so, to
	 * every role, and every screen only Claims uses sends a person here.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		acceptClaimsAgreement,
		loadClaimsAgreement,
		withdrawSigningConsent,
		type ClaimsAgreement
	} from '#lib/billingSetup.js';
	import { feedbackOpener } from '#lib/feedbackContext.js';
	import { formatInstant } from '#lib/dates.js';
	import { termsOfServiceUrl } from '#lib/legal.js';
	import { billingSetupName, hasMedicaidBilling, MEDICAID_BILLING_OFF } from '#lib/medicaidBilling.js';
	import { isOwner, isOwnerOrAdmin } from '#lib/roles.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../+layout.js';
	import DoulasByPrograms from './DoulasByPrograms.svelte';
	import PayerEnrollments from './PayerEnrollments.svelte';
	import EnrollmentTasks from '../../enrollment-tasks/EnrollmentTasks.svelte';

	const session = $derived((page.data as { session: PracticeSession }).session);
	const isBillingOn = $derived(hasMedicaidBilling(session));
	const canSee = $derived(isBillingOn && isOwnerOrAdmin(session));
	const ask = feedbackOpener();
	const isPracticeOwner = $derived(isOwner(session));

	const agreementRead = new PageRead<ClaimsAgreement>();
	const agreement = $derived(agreementRead.value);
	let actionError = $state('');
	let isSubmitting = $state(false);

	onMount(async () => {
		if (canSee) {
			await agreementRead.load(
				() => loadClaimsAgreement(apiFetchWithSession, page.params.practiceId!),
				'Failed to load Claims'
			);
		}
	});

	async function act(run: () => Promise<ClaimsAgreement>) {
		actionError = '';
		isSubmitting = true;
		try {
			agreementRead.set(await run());
		} catch (error_) {
			actionError = error_ instanceof Error ? error_.message : 'Failed to save this change';
		} finally {
			isSubmitting = false;
		}
	}

	const accept = () =>
		act(() => acceptClaimsAgreement(apiFetchWithSession, page.params.practiceId!, agreement!));
	const withdraw = () => act(() => withdrawSigningConsent(apiFetchWithSession, page.params.practiceId!));

	const rows = $derived.by((): SummaryListRow[] => {
		if (!agreement?.accepted) return [];
		const answer: SummaryListRow[] = [
			{ label: 'Business associate agreement', value: `Accepted by ${agreement.acceptedBy} on ${formatInstant(agreement.acceptedAt, session.timezone)}` },
			{
				label: 'Clearinghouse signing consent',
				value: agreement.consentWithdrawn
					? `Withdrawn by ${agreement.withdrawnBy} on ${formatInstant(agreement.withdrawnAt, session.timezone)}`
					: `Given by ${agreement.acceptedBy} on ${formatInstant(agreement.acceptedAt, session.timezone)}`
			}
		];
		return answer;
	});
</script>


{#snippet notices()}
	{#if actionError}
		<Notice variant="error" message={actionError} />
	{/if}
	{#if agreementRead.refreshError}
		<Notice variant="error" message={agreementRead.refreshError} />
	{/if}
{/snippet}

{#snippet notAllowed()}
	<Notice variant="info" message="Only a Practice Owner or Admin can see Claims." />
{/snippet}

{#snippet notOnYet()}
	<stack-l space="var(--space-related)">
		<Text text={MEDICAID_BILLING_OFF} />
		<div><Button label="Send feedback to ask for it" onClick={ask} /></div>
	</stack-l>
{/snippet}

{#snippet agreementSection()}
	<stack-l space="var(--space-related)">
		<Heading level={2} variant="card" text="Agreement and consent" />
		<Text
			text="Your first electronic eligibility check makes your Practice a HIPAA covered entity. From then on, everything DoulaCloud holds for your Practice is protected health information. The business associate agreement says how DoulaCloud handles it."
		/>
		<Text text="DoulaCloud checks no eligibility, files no enrollment and sends no claim until an Owner accepts." />
		<Link href={termsOfServiceUrl} label="Read the business associate agreement in the Terms of Service" />
		{#if agreement}
			{#if agreement.accepted}
				<SummaryList {rows} />
			{/if}
			{#if !agreement.accepted || agreement.consentWithdrawn}
				{@render consent(agreement)}
			{:else if isPracticeOwner}
				<Button variant="secondary" label="Withdraw consent" loading={isSubmitting} onClick={withdraw} />
				<Text text="DoulaCloud then files no new enrollment form and asks Stedi to cancel any request not yet with the Payer. Live enrollments and the agreement stay." />
			{/if}
		{/if}
	</stack-l>
{/snippet}

{#snippet payerEnrollmentsSection()}
	<PayerEnrollments practiceId={page.params.practiceId!} timezone={session.timezone} />
{/snippet}

{#snippet consent(read: ClaimsAgreement)}
	<stack-l space="var(--space-related)">
		<Heading level={4} variant="card" text="Clearinghouse signing consent" />
		<Text text={read.consentText} />
		{#if isPracticeOwner}
			<Button
				label={read.accepted ? 'Give consent again' : 'Accept and give consent'}
				loading={isSubmitting}
				onClick={accept}
			/>
		{:else}
			<Notice variant="info" message="Only a Practice Owner can accept the agreement and give this consent." />
		{/if}
	</stack-l>
{/snippet}

{#snippet enrollmentTasks()}
	<EnrollmentTasks practiceId={page.params.practiceId!} timezone={session.timezone} />
{/snippet}

{#snippet doulasByPrograms()}
	<DoulasByPrograms />
{/snippet}

{#snippet intro()}
	<Text text="Only if you bill insurance or Medicaid." tone="muted" />
{/snippet}

{#snippet help()}
	{#if canSee}
		<SettingHelp
			href={settingHelpHref('billing-setup', session)}
			name="Claims"
			text="A Claim asks an insurer or Medicaid to pay you for a Client's care. Before you can send one, an Owner accepts the agreement here, and you sign up with any payer that asks for it."
		/>
	{/if}
{/snippet}

<!--
	Claims' later sections (Payer enrollments, #3469; the doulas-by-
	programs grid, #3471) are further entries in this array, below the
	agreement: each one a snippet that reads its own endpoint.
-->
<FormPage
	title={billingSetupName(session)}
	intro={canSee ? intro : undefined}
	{help}
	fieldsets={canSee
		? [{ content: notices }, { content: agreementSection }, { content: payerEnrollmentsSection }, { content: enrollmentTasks }, { content: doulasByPrograms }]
		: [{ content: isBillingOn ? notAllowed : notOnYet }]}
	read={canSee ? agreementRead.frame('Loading Claims') : undefined}
/>
