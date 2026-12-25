<!--
@component
The close of a page drawn as cards: the tinted panel again, with the ask on
one side and the waitlist form on the other.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';

	interface Properties {
		children: Snippet;
	}

	let { children }: Properties = $props();
</script>

<section class="first">
	<stack-l class="pitch">
		{@render children()}
	</stack-l>
	<div class="bill">
		<WaitlistCard action={WAITLIST_FORM_ACTION} />
	</div>
</section>

<style>
	.pitch {
		align-self: flex-start;
	}
</style>
