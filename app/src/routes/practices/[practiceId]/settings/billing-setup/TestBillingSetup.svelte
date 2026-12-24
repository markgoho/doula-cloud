<script lang="ts">
	/*
	 * The page inside something that answers its ask for the Feedback drawer,
	 * as the Staff shell does (practices/+layout.svelte).
	 */
	import { provideFeedback } from '#lib/feedbackContext.js';
	import Page from './+page.svelte';

	let { openDrawer }: { openDrawer: () => void } = $props();

	provideFeedback(() => openDrawer());
</script>

<Page />
