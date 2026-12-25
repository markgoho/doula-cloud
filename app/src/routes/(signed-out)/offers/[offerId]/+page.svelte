<script lang="ts">
	/**
	 * The pre-account Offer read (#230, ADR-0008). The link in the email
	 * carries the Invitation token; the six-digit code is typed here. Both
	 * together open exactly one Offer, and what it serves is the four
	 * decidable facts plus the terms -- enough to decide, and nothing about
	 * the Client or the practice.
	 *
	 * Declining works from here, without an account. Accepting cannot: an
	 * attachment to an Engagement names a person, so accepting means
	 * joining the practice first, through the same token this page already
	 * holds.
	 */
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetch } from '#lib/api.js';
	import { openEmailedLink } from '#lib/emailedLink.svelte.js';
	import {
		clientFactRows,
		declinePreAccountOffer,
		formatFee,
		getsWorkRows,
		offerStateLabels,
		isOfferOver,
		isOpen,
		loadPreAccountOffer,
		type PreAccountOffer
	} from '#lib/offer.js';
	import { FormSubmission, orThrownMessage, type FormError } from '#lib/formSubmission.svelte.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import DeclineOfferDialog from '#lib/components/organisms/DeclineOfferDialog.svelte';
	import UnusableLink from '#lib/components/molecules/UnusableLink.svelte';
	import EntryPage from '#lib/components/templates/EntryPage.svelte';

	const codeId = 'offer-access-code';
	const CODE_PATTERN = /^\d{6}$/;

	const link = openEmailedLink();
	const { token } = link;
	const joinPath = resolve('/(signed-out)/accept-invite');
	const offerId = $derived(page.params.offerId!);

	let code = $state('');
	let offer = $state<PreAccountOffer | undefined>();
	/*
	 * Declining's own failure, kept apart from the access-code form's
	 * (#804): a rejected `onConfirm` leaves the dialog open over an
	 * `inert` page, so it is reported as a `Notice` inside the dialog
	 * rather than as an entry in the summary behind it, whose fragment
	 * link could not focus anything anyway.
	 */
	let declineError = $state('');
	let isDeclineDialogOpen = $state(false);

	/*
	 * The Offer's facts, through `RecordFacts` (ADR-0077): the due date and
	 * the fee say what they are, so they carry an icon and no visible label;
	 * the initial and the area are bare values, so they keep theirs. #230: she opens
	 * the link in March and gets a closed offer, not the Client's due
	 * date. The BFF stops serving these once the Offer is terminal; the
	 * page stops asking for their row.
	 */
	function offerFacts(shown: PreAccountOffer): RecordFact[] {
		const facts: RecordFact[] = [];
		if (shown.state === 'offered') {
			for (const row of clientFactRows(shown)) {
				facts.push(row.label === 'Due date' ? { ...row, icon: 'calendar-blank' } : row);
			}
		}
		facts.push({ label: 'Fee', value: formatFee(shown.amountCents), icon: 'hand-coins' });
		if (shown.terms) {
			facts.push({ label: 'Terms', value: shown.terms });
		}
		if (shown.state === 'offered') facts.push(...getsWorkRows(shown));
		facts.push({ label: 'Status', value: offerStateLabels[shown.state] });
		return facts;
	}
	const submission = new FormSubmission();

	/*
	 * The page's own refusal, in our words rather than the browser's
	 * (#1107, ADR-0021's Recover from validation errors pattern). Both
	 * messages name the next action and what a code looks like, because a
	 * person reaching this screen is often unsure why she is being asked
	 * for a code at all -- and the format one is written in the
	 * "in the correct format, like ..." shape `formErrors.ts` already uses
	 * for an address, so the two read the same way.
	 *
	 * `undefined` rather than an empty array, because `run` reads any
	 * returned value as the refusal itself: an empty array would be a
	 * refusal of nothing, which stops the load and reports no reason.
	 */
	function codeRefusal(entered: string): FormError[] | undefined {
		if (entered === '') {
			return [{ message: 'Enter the six-digit code from your email', targetId: codeId }];
		}
		if (!CODE_PATTERN.test(entered)) {
			return [{ message: 'Enter the code in the correct format, like 123456', targetId: codeId }];
		}
		return undefined;
	}

	// Another open Offer to the same person can carry the same token, so only
	// this Offer's copy goes, and the one its join link made.
	const forgetLink = () => link.forget((pathname) => pathname === joinPath);

	async function handleOpen(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const entered = code.trim();
			const refused = codeRefusal(entered);
			if (refused) return refused;

			/*
			 * A wrong code and an expired token come back as one sentence
			 * the BFF wrote, and it deliberately does not say which of the
			 * two credentials was the wrong one -- so the refusal it throws
			 * reports untargeted, the same way `recovery-code`'s does.
			 */
			try {
				offer = await loadPreAccountOffer(apiFetch, offerId, token, entered);
			} catch (error_) {
				if (isOfferOver(error_)) forgetLink();
				throw error_;
			}
			if (!isOpen(offer)) forgetLink();
		}, orThrownMessage);
	}

	async function handleDecline(reason: string | undefined) {
		declineError = '';
		try {
			const decided = await declinePreAccountOffer(apiFetch, offerId, token, code.trim(), reason);
			forgetLink();
			offer &&= { ...offer, state: decided.state };
		} catch (error_) {
			if (isOfferOver(error_)) forgetLink();
			// Rethrown so ConfirmDialog stays open and renders this inside
			// itself (#804), rather than closing over a failure with no
			// account to sign back into and try again from.
			declineError = error_ instanceof Error ? error_.message : "We couldn't decline this offer. Try again.";
			throw error_;
		}
	}
</script>

{#snippet errorSummary()}
	<!--
		Above the `<h1>`, which is GOV.UK's own position and the same one
		`EntryPage` already puts every other archetype-A error summary in
		(#1222). This route joins `login`, `signup` and `accept-invite` on
		`EntryPage` rather than staying a raw exception: the "open a code,
		then read a record with decision controls" shape is not new here --
		`accept-invite`'s existing-Staff branch already puts a read-only
		summary (name, work state) and a link out inside `EntryPage`'s one
		`content` region, so a second consumer of that shape already existed
		before this route adopted it. ADR-0018's "two named exits" section
		governs building a NEW Template or variant for a shape that does not
		fit; reusing this one is not that -- `content` is already a single
		generic region built to hold whichever of a route's own steps is
		current, and this route's three (missing token, access-code form,
		record summary) are one more branch of the same kind accept-invite
		already proved fits.
	-->
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet content()}
	{#if !token}
		<!-- #2025: the offer is in the Practice's hands, so the way on is to ask it again. -->
		<UnusableLink message={link.noTokenMessage} next={{ text: 'Ask the Practice to send the Offer again.' }} />
	{:else if !offer}
		<Text text="Enter the six-digit code from the email to open this offer." tone="variant" />
		<StackedForm onSubmit={handleOpen}>
			<!-- Six digits: GOV.UK's 10-character step, the smallest that holds them (#1216). -->
			<LabeledField id={codeId} label="Access code" error={submission.errorFor(codeId)} width={10}>
				{#snippet children({ id, describedBy, invalid, width })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						{width}
						inputmode="numeric"
						maxlength={6}
						value={code}
						onInput={(value) => (code = value)}
						required
					/>
				{/snippet}
			</LabeledField>
			<FormActions>
				<Button label="Open offer" type="submit" loading={submission.isSubmitting} />
			</FormActions>
		</StackedForm>
	{:else}
		<RecordFacts facts={offerFacts(offer)} arrangement="card" />

		{#if offer.state === 'offered'}
			{#if offer.getsWork === 'first_yes'}
				<Text text="Accepting this work means joining the Practice, so that the Offer can be recorded in your name." tone="variant" />
			{/if}
			<cluster-l space="var(--space-4)" align="center">
				<Link
					href={`${joinPath}#token=${encodeURIComponent(token)}`}
					label={offer.getsWork === 'first_yes' ? 'Join and accept' : 'Join and answer'}
					variant="start"
				/>
				<Button label="Decline" variant="text" onClick={() => (isDeclineDialogOpen = true)} />
			</cluster-l>
			<DeclineOfferDialog bind:open={isDeclineDialogOpen} error={declineError} onConfirm={handleDecline} />
		{/if}
	{/if}
{/snippet}

<EntryPage
	title="An offer of work"
	errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	{content}
/>
