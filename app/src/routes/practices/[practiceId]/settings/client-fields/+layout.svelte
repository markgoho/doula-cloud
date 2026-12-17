<script lang="ts">
	/*
	 * The Practice questions stay drawn while one of them is open in its
	 * drawer (#3617): the list is this layout's, and a question's page is
	 * only the drawer, a new one for each question.
	 */
	import type { Snippet } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import ClientFieldsList from './ClientFieldsList.svelte';

	let { children }: { children: Snippet } = $props();
</script>

<ClientFieldsList />
{#key page.params.questionId}
	{@render children()}
{/key}
