<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { FeedbackLists } from '#lib/feedbackLists.js';
	import { keepFeedbackLists } from './heldLists.js';

	let { children } = $props();

	// Held here, so an opened piece's way back finds the list as it was left.
	keepFeedbackLists(new FeedbackLists(() => goto(resolve('/sign-in')), fetch));
</script>

{@render children()}
