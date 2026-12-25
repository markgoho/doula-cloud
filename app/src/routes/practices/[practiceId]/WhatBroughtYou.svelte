<script lang="ts">
	/*
	 * The one question a new Practice's Owner is asked, on the Overview with no
	 * Client yet (ADR-0088). It is sent as Feedback, so the Privacy Policy's
	 * line on Feedback covers it and it reaches the same place. Nothing records
	 * that it was asked: the screen it sits on goes with the first Client.
	 */
	import { apiFetchWithSession } from '#lib/api.js';
	import { KIND_SOMETHING_ELSE, sendStaffFeedback } from '#lib/feedback.js';
	import { rolesLabel } from '#lib/roles.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import FeedbackForm from '#lib/components/organisms/FeedbackForm.svelte';

	let { practiceId, practiceName, roles }: { practiceId: string; practiceName: string; roles: string[] } = $props();

	const QUESTION = 'What was going on when you went looking for something like DoulaCloud?';

	let isSent = $state(false);
</script>

{#if isSent}
	<Notice variant="status" message="Sent. Thank you." isFocusedOnAppear />
{:else}
	<FeedbackForm
		fixedKind={KIND_SOMETHING_ELSE}
		textLabel={QUESTION}
		errorText="Enter your answer"
		textHint="Optional. Leave out your Clients' names."
		destination="This goes to Mark, who built DoulaCloud."
		detailsSummary="What else we send with your answer"
		roleAndPractice={`${rolesLabel(roles)}, ${practiceName}`}
		submitLabel="Send"
		submitVariant="secondary"
		keeps="what-brought-you"
		onSend={(input) =>
			sendStaffFeedback(apiFetchWithSession, { ...input, text: `${QUESTION}\n\n${input.text}`, practiceId })}
		onSent={() => (isSent = true)}
	/>
{/if}
