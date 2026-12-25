<script lang="ts">
	/*
	 * The Feedback drawer (#1502), for the shell that hosts it:
	 * `StaffFeedback` (#1527) and `PortalFeedback` (#1528) each pass their
	 * own words and keep their own props, so the wiring lives here once. It
	 * draws no bar: the avatar menu's row calls
	 * `open()` (#3025, #3441).
	 *
	 * Once sent, the Notice takes the form's place inside the drawer. Drawn on
	 * the page instead, it added its own height to a shell that already fills
	 * the window, and pushed the whole app up.
	 *
	 * `onSend` owns the actual POST: the host layout closes its own
	 * `practiceId` or `engagementId` over it, so this organism never imports
	 * `#lib/api.js`.
	 *
	 * Each host layout wraps its feedback component in `{#key page.url.
	 * pathname}`: a navigation inside the layout never remounts it, so a
	 * draft, an open drawer or a just-sent Notice would otherwise follow a
	 * person from one screen to the next.
	 */
	import { feedbackSentNotice, type ClientInput } from '#lib/feedback.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import FeedbackForm from '#lib/components/organisms/FeedbackForm.svelte';
	import type { Properties } from './FeedbackDrawer.types.js';

	const idPrefix = $props.id();
	const drawerId = `${idPrefix}-drawer`;

	let {
		email,
		drawerHeading,
		introText,
		destination,
		sentBy,
		roleAndPractice,
		keeps,
		onSend
	}: Properties = $props();

	let isOpen = $state(false);
	let sentMessage = $state<string | undefined>();

	export function open(): void {
		sentMessage = undefined;
		isOpen = true;
	}

	function handleSent(): void {
		sentMessage = feedbackSentNotice(email, sentBy);
	}
</script>

<Drawer id={drawerId} bind:open={isOpen} heading={drawerHeading}>
	{#if sentMessage}
		<Notice variant="status" message={sentMessage} isFocusedOnAppear />
	{:else}
		<Text text={introText} />
		<FeedbackForm
			legend="What kind of feedback is it?"
			errorKind="Select what kind of feedback it is"
			textLabel="Tell us more"
			textHint="What were you trying to do, and what happened?"
			{destination}
			detailsSummary="What else we send with your feedback"
			{roleAndPractice}
			keeps={isOpen ? keeps : undefined}
			{onSend}
			onSent={handleSent}
		/>
	{/if}
</Drawer>
