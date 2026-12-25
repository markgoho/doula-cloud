<script lang="ts">
	/*
	 * The Feedback drawer, wired for the Portal shell (#1502, #1528, #3441):
	 * every signed-in Portal screen gets the same drawer and send behavior
	 * from `FeedbackDrawer`, with the words that are the Portal's own. It
	 * draws no bar: the account menu's "Tell us what you think" row calls
	 * `open()`.
	 *
	 * `practiceName` is optional (#1528's own AC): a Portal Account
	 * reaches Clients at more than one Practice (ADR-0015), so a screen
	 * with no single Engagement in view -- today, only the brief window
	 * before `engagements/[engagementId]/+layout.ts`'s load resolves --
	 * has no one Practice to name, and the copy below reads "your doula's
	 * Practice" in its place rather than waiting on a value that may
	 * never narrow to one.
	 */
	import type { ClientInput } from '#lib/feedback.js';
	import FeedbackDrawer from '#lib/components/organisms/FeedbackDrawer.svelte';
	import type { Properties } from './PortalFeedback.types.js';

	let { email, practiceName, onSend }: Properties = $props();

	let feedback = $state<FeedbackDrawer>();

	export function open(): void {
		feedback?.open();
	}

	const roleAndPractice = $derived(practiceName === undefined ? undefined : `Client, ${practiceName}`); // voice:ignore: the team reads this label, not the Client

	const intro = $derived(
		practiceName === undefined
			? "Your doula's Practice uses DoulaCloud to run this portal. The DoulaCloud team reads every piece of feedback."
			: `${practiceName} uses DoulaCloud to run this portal. The DoulaCloud team reads every piece of feedback.`
	);

	const destination = $derived(
		practiceName === undefined
			? "This goes to the DoulaCloud team, not to your doula's Practice. For anything about your care, message your doula."
			: `This goes to the DoulaCloud team, not to ${practiceName}. For anything about your care, message your doula.`
	);
</script>

<FeedbackDrawer
	bind:this={feedback}
	{email}
	drawerHeading="Send feedback about this portal"
	introText={intro}
	{destination}
	sentBy="the DoulaCloud team"
	{roleAndPractice}
	{onSend}
/>
