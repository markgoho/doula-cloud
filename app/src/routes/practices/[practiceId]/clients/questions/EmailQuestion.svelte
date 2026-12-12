<script lang="ts">
	/*
	 * The email address, on its own page. GOV.UK has a pattern for an
	 * email address and a pattern for a phone number and none for
	 * "contact details", which is why this is not one screen with the
	 * next one (#466).
	 *
	 * A `{ as: 'label' }` question, which is where the Template's
	 * `describedBy` has to reach the input and the input has to carry the
	 * same id that went in as `question.for` -- the two halves #464 left
	 * to the route. Optional, and the label says so (#1610).
	 */
	import Notice from '#lib/components/atoms/Notice.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import JourneyQuestion from './JourneyQuestion.svelte';
	import type { QuestionJourney } from './questionJourney.js';

	/*
	 * `emailOnFile` is the address her record holds. A save that changes
	 * it revokes any portal invite still waiting at the old address
	 * (`portalinvite/outbox.go`'s live-read-at-send rule), so the page
	 * says so before the save rather than after it -- what the Edit form
	 * said until #2048 retired it.
	 */
	let {
		journey,
		emailOnFile = '',
		portalAccess = 'none'
	}: { journey: QuestionJourney; emailOnFile?: string; portalAccess?: 'none' | 'invited' | 'accepted' } = $props();

	const FIELD_ID = 'intake-email';
	const USED_FOR = 'The invitation to sign in and each Invoice are emailed to this address.';

	/*
	 * What a change does, from `edit.go` and `portalinvite`'s lifecycle: only
	 * a waiting invite is withdrawn, and a portal login that has been
	 * accepted is the Client's own, so it is untouched (GLOSSARY, Client).
	 */
	const hint = $derived(
		{
			none: USED_FOR,
			invited: `${USED_FOR} Changing it cancels the invite sent to the old one. Send a new invite from ${journey.knownAs}'s record.`,
			accepted: `${USED_FOR} Changing it does not change how ${journey.knownAs} signs in to the portal.`
		}[portalAccess]
	);

	const hasChangedEmail = $derived(
		emailOnFile !== '' && journey.draft.answers.email.trim() !== emailOnFile
	);
</script>

<JourneyQuestion
	{journey}
	stepId="email"
	question={{ as: 'label', text: `What is ${journey.knownAs}'s email address? (optional)`, for: FIELD_ID }}
	{hint}
>
	{#snippet controls({ describedBy, invalid })}
		<stack-l space="var(--space-4)">
			<TextInput
				id={FIELD_ID}
				{describedBy}
				{invalid}
				type="email"
				value={journey.draft.answers.email}
				onInput={(value) => journey.draft.update({ email: value })}
				autocomplete="off"
			/>
			{#if hasChangedEmail}
				<Notice
					variant="info"
					message="Saving a new email address cancels any invitation to sign in sent to the old one."
				/>
			{/if}
		</stack-l>
	{/snippet}
</JourneyQuestion>
