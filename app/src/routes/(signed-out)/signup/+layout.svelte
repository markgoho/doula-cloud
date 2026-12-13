<script lang="ts">
	/*
	 * Hands the journey who is signed in (#3377), before any page of it
	 * draws. See `+layout.ts`.
	 */
	import { untrack } from 'svelte';
	import { signupDraft } from './signupJourney.svelte.js';
	import type { LayoutProps as LayoutProperties } from './$types';

	let { data, children }: LayoutProperties = $props();

	// Reads `identity` alone: `setIdentity` also reads and writes the
	// answers, which must not make this effect run again.
	$effect.pre(() => {
		const { identity } = data;
		untrack(() => signupDraft.setIdentity(identity));
	});
</script>

{@render children()}
