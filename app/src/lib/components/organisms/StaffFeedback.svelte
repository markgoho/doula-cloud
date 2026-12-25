<script lang="ts">
	/*
	 * The Feedback drawer, wired for the Staff shell (#1502, #1527, #3025):
	 * every signed-in Staff screen gets the same drawer and send behavior
	 * from `BetaFeedback`, with the words that are the Staff side's own.
	 * It draws no bar: the avatar menu's "Tell us what you think" row calls
	 * `open()`.
	 *
	 * `practiceName`/`roles` are optional and travel together: `/account`
	 * sits outside every Practice, and passes neither, which is exactly
	 * what no role line in the disclosure means.
	 */
	import type { ClientInput } from '#lib/feedback.js';
	import { rolesLabel } from '#lib/roles.js';
	import BetaFeedback from '#lib/components/organisms/BetaFeedback.svelte';
	import type { Properties } from './StaffFeedback.types.js';

	let { email, practiceName, roles, onSend }: Properties = $props();

	let feedback = $state<BetaFeedback>();

	export function open(): void {
		feedback?.open();
	}

	const roleAndPractice = $derived(
		practiceName !== undefined && roles !== undefined && roles.length > 0
			? `${rolesLabel(roles)}, ${practiceName}`
			: undefined
	);
</script>

<BetaFeedback
	bind:this={feedback}
	{email}
	drawerHeading="Send feedback to DoulaCloud"
	introText="The DoulaCloud team reads every piece of feedback during the pilot. It is how we decide what to fix first."
	destination="This goes to the DoulaCloud team, not to your Practice."
	sentBy="Mark Goho, who builds DoulaCloud,"
	{roleAndPractice}
	keeps="feedback"
	{onSend}
/>
