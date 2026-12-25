<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import QuestionBrowser from '#lib/components/QuestionBrowser.svelte';

	let { children } = $props();

	let words = $state('');

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

{#key page.params.filter}
	<QuestionBrowser slug={page.params.filter} selectedId={page.params.questionId} bind:words onsignedout={signedOut} />
{/key}
{@render children()}
