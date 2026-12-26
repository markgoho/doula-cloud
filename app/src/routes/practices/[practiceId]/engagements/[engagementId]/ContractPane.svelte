<script lang="ts">
	import { agreedHours } from '#lib/addedHours.js';
	import { mergeFieldLabel, type Contract } from '#lib/contract.js';
	import { resolve } from '$app/paths';
	import { yourFeeRows, YOUR_FEE_LINE } from '#lib/engagementDetail.js';
	import { ratesHrefFrom } from '#lib/ratesAddress.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import AgreedHours from '#lib/components/molecules/AgreedHours.svelte';
	import ContractStatus from '#lib/components/molecules/ContractStatus.svelte';
	import ContractView from '#lib/components/molecules/ContractView.svelte';
	import EarlierContracts from '#lib/components/molecules/EarlierContracts.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import AddCare from './AddCare.svelte';
	import ContractDraftFields from './ContractDraftFields.svelte';
	import ContractTermsFields from './ContractTermsFields.svelte';
	import type { Properties } from './ContractPane.types.js';

	let {
		section,
		session,
		reference,
		clientName,
		yourFee,
		canAddCare,
		invite,
		inviteControl,
		inviteRefusal,
		blockedAddress,
		inviteResult,
		loadFailure
	}: Properties = $props();

	const contract = $derived(section.contract);
	// The settings hub lists Rates only for an Owner or Admin, so only they get the link; anyone else is told who can set the rate.
	const noRateMessage = $derived(
		section.canDecide
			? `Your Practice has no ${section.kind} rate yet, so you can't make a Contract.`
			: `Your Practice has no ${section.kind} rate yet, so you can't make a Contract. Ask an owner or admin to set one.`
	);
</script>

<!-- #1885: the reason a Contract cannot be created yet, before the click, and the way out. -->
{#snippet contractRateBlock()}
	{#if section.isRatesUnread}
		{@render loadFailure('the rates', section.loadRates)}
	{:else if section.isRateMissing}
		<Notice
			variant="info"
			message={noRateMessage}
			link={section.canDecide
				? { href: ratesHrefFrom(reference.practiceId, reference.engagementId), label: `Set the ${section.kind} rate` }
				: undefined}
		/>
	{/if}
{/snippet}

{#snippet added(contract: Contract)}
	{#if agreedHours(contract).length > 0}
		<stack-l space="var(--space-3)">
			<Heading level={3} text="Added care" />
			<AgreedHours hours={agreedHours(contract)} timeZone={session.timezone} fetchPdf={section.canReadMoney ? section.fetchAddedHoursPdf : undefined} />
		</stack-l>
	{/if}
{/snippet}

{#snippet yourFeeBlock()}
	{#if yourFee}
		<stack-l space="var(--space-3)">
			<Heading level={3} text="Your fee" />
			<Text text={YOUR_FEE_LINE} tone="muted" />
			<SummaryList rows={yourFeeRows(yourFee, session.timezone)}>
				{#snippet value(row)}
					{row.value}{#if row.note}<span class="fee-note">{row.note}</span>{/if}
				{/snippet}
			</SummaryList>
			<Heading level={3} text="The Client's Contract" />
		</stack-l>
	{/if}
{/snippet}

{#if section.isRead}
	{#if section.isUnread}
		{@render loadFailure('the Contract', () => section.load())}
	{:else if section.isFormOpen}
		<!-- #2004: a Draft's merge fields, only when asked. -->
		<StackedForm onSubmit={section.save} onCancel={section.cancelForm} keeps="contract:{reference.engagementId}">
			<Heading level={3} text={section.isStarting ? 'Make a Contract' : 'Change the Draft Contract'} focusOnAppearing />
			{#if section.formErrors.length > 0}
				<ErrorSummary errors={section.formErrors} />
			{:else if section.error}
				<Notice variant="error" message={section.error} />
			{/if}
			{#if section.isStarting}
				<ContractTermsFields
					terms={section.terms}
					offer={section.termsOffer}
					errors={section.formErrors}
					canPrice={section.canDecide}
					canReadMoney={section.canReadMoney}
					onChange={section.changeTerms}
				/>
			{:else}
				<ContractDraftFields {section} />
			{/if}
			<FormActions>
				<Button label={section.isStarting ? 'Make a Contract' : 'Save Contract'} type="submit" loading={section.isBusy} />
				<Button label="Cancel" variant="secondary" onClick={section.cancelForm} />
			</FormActions>
		</StackedForm>
	{:else if contract}
		{#if section.error}
			<Notice variant="error" message={section.error} />
		{/if}
		{@render inviteResult()}
		{@render yourFeeBlock()}
		<ContractStatus
			timeZone={session.timezone}
			drafted={contract.drafted}
			status={contract.status}
			{clientName}
			hasSignedPdf={contract.hasSignedPdf && !section.isEarlierPdf}
			priceLabel={agreedHours(contract).length > 0 ? 'Price with added care' : 'Price'}
			amountChangedAt={contract.amountChangedAt}
			voidRequests={contract.voidRequests}
			viewerId={session.staffId}
			sent={contract.sent}
			signed={contract.signed}
			voided={contract.voided}
			isVoidedByErasure={contract.voidedByErasure}
			openedAt={contract.openedAt}
			reminded={contract.reminded}
			canRemindOn={contract.canRemindOn}
			remindWithheld={contract.remindWithheld}
			onRemind={contract.canRemind ? section.remind : undefined}
			price={section.price}
			rows={contract.terms}
			onTakeBack={section.canDecide ? section.takeBack : undefined}
			onVoid={section.canDecide ? section.voidContract : undefined}
			voidHref={contract.openInvoices?.length
				? resolve('/practices/[practiceId]/engagements/[engagementId]/void-contract', reference)
				: undefined}
			onDownloadPdf={section.canReadMoney ? section.downloadSignedPdf : undefined}
			onRequestVoid={section.canDecide ? undefined : section.requestVoid}
			onDeclineVoidRequest={section.canDecide ? section.declineVoidRequest : undefined}
			textLabel={section.canReadMoney ? 'Read the Contract text' : 'Read the Client’s Contract text'}
		>
			{#snippet acts()}
				{#if contract.status === 'draft'}
				<!--
					#258: block over warn -- a blank merge field is a legal
					document defect, so Send is withheld with the reason and
					the fields named, rather than reporting the server's
					refusal after the click. #255: a Contract sent to a
					never-invited Client would land in 'sent' with nothing able
					to move it back out, so Send waits for the portal invite --
					the same precondition PostSendContractHandler enforces. A
					withheld Send is absent, never disabled (govuk-alignment.md,
					the Button row): the Notice is the reason.
				-->
				{#if section.missingFields.length > 0}
					<Notice
						variant="info"
						message={`Fill in every merge field before sending the Contract. Missing: ${section.missingFields
							.map((key) => mergeFieldLabel(key))
							.join(', ')}.`}
					/>
				{:else if invite.signIn.state === 'blocked'}
					<div class="own-row">{@render blockedAddress()}</div>
				{:else if invite.draftBlock}
					<Notice variant="info" message={invite.draftBlock} />
					{@render inviteRefusal()}
				{/if}
				<cluster-l space="var(--space-3)">
					{#if section.missingFields.length === 0 && invite.signIn.offer === 'new'}
						{@render inviteControl()}
					{/if}
					{#if section.missingFields.length === 0 && invite.canReach}
						<Button label="Send Contract" onClick={section.send} loading={section.isBusy} />
					{/if}
					{#if section.canChange}
						<Button
							label="Change the Draft Contract"
							variant="secondary"
							onClick={section.openForm}
							focusOnAppearing={section.isOpenerRefocused}
						/>
					{/if}
				</cluster-l>
			{/if}
			{/snippet}
			{#snippet text()}
				{#if !section.canReadMoney}
					<Text
						text="This is the Contract the Client signs with the Practice. What you agreed to is listed above."
						tone="muted"
					/>
				{/if}
				<ContractView prose={contract.prose} values={contract.values} headingLevel={4} />
			{/snippet}
		</ContractStatus>
		{#if contract.status === 'signed' && contract.postpartumHours?.included !== false}
			<AddCare {section} isPostpartum={section.kind === 'postpartum'} {clientName} firstName={invite.firstName ?? clientName} timeZone={session.timezone} canAdd={canAddCare}>
				{@render added(contract)}
			</AddCare>
		{:else}
			{@render added(contract)}
		{/if}
		{#if contract.earlier}
			<EarlierContracts
				earlier={contract.earlier}
				timeZone={session.timezone}
				onDownloadPdf={section.isEarlierPdf && section.canReadMoney ? section.downloadSignedPdf : undefined}
			/>
		{/if}
		{#if contract.status === 'voided'}
			<!--
				#2260: a voided Contract ends nothing about the Engagement, and
				the Invoices section below says to send a new one, so the
				section offers the act its own message names, under the same
				rate gate as the first (#1885). The API allows one Contract
				that is not voided beside any number that are (#72); the new
				Draft names the voided one's signed PDF as the earlier
				Contract's (#1229). Create and void are each on the
				Engagement's activity, with who did them.
			-->
			{@render contractRateBlock()}
			{#if section.canCreate}
				<cluster-l space="var(--space-3)">
					<Button label="Make a Contract" variant="secondary" onClick={section.create} focusOnAppearing={section.isOpenerRefocused} />
				</cluster-l>
			{/if}
		{/if}
	{:else}
		<!--
			#2003: the reader's own agreed fee, where the drawing puts it,
			even before a Contract exists. ADR-0008 gives a contractor this
			and never the Practice's price; the BFF sends it only to the
			person whose fee it is.
		-->
		{@render inviteResult()}
		{@render yourFeeBlock()}
		{#if section.error}
			<Notice variant="error" message={section.error} />
		{/if}
		{@render contractRateBlock()}
		{#if invite.signIn.state !== 'signedIn'}
			<!--
				#2146: a Client signs in the portal, so before there is a
				Contract the section says so and offers the invite beside
				Create, or says why it cannot be sent.
			-->
			{#if invite.signIn.state === 'neverInvited'}
				<EmptyState message={`No Contract yet. ${invite.firstName} has no sign-in yet.`} />
			{:else}
				<EmptyState message="No Contract yet." />
				{#if invite.block}
					<Notice variant="info" message={invite.block} />
				{:else}
					{@render blockedAddress()}
				{/if}
			{/if}
			{@render inviteRefusal()}
			{#if invite.signIn.offer !== 'none' || section.canCreate}
				<cluster-l space="var(--space-3)">
					{#if invite.signIn.offer !== 'none'}
						{@render inviteControl()}
					{/if}
					{#if section.canCreate}
						<Button label="Make a Contract" variant="secondary" onClick={section.create} focusOnAppearing={section.isOpenerRefocused} />
					{/if}
				</cluster-l>
			{/if}
		{:else}
			<EmptyState
				message="No Contract yet."
				action={section.canCreate ? { label: 'Make a Contract', onClick: section.create, focusOnAppearing: section.isOpenerRefocused } : undefined}
			/>
		{/if}
	{/if}
{:else}
	<Skeleton label="Loading the Contract" />
{/if}

<style>
	@layer components {
		.own-row {
			flex-basis: 100%;
		}

		.fee-note {
			display: block;
			color: var(--color-on-surface-muted);
			font-weight: var(--font-weight-normal);
		}
	}
</style>
