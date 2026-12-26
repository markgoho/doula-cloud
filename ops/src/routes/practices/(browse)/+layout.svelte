<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { PracticeLists } from '#lib/practiceLists.js';
	import { keepPracticeLists } from './heldLists.js';

	let { children } = $props();

	// Held here, so an opened Practice's way back finds the list as it was left.
	keepPracticeLists(new PracticeLists(() => goto(resolve('/sign-in')), fetch));
</script>

{@render children()}
