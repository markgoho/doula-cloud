<script lang="ts">
	import { page } from '$app/state';
	import OpenedPractice from '#lib/components/OpenedPractice.svelte';
	import { practiceLists } from '../heldLists.js';

	const lists = practiceLists();
</script>

<svelte:head><title>Practice – DoulaCloud operations</title></svelte:head>

{#key page.params.practiceId}
	<OpenedPractice {lists} practiceId={page.params.practiceId!} />
{/key}
