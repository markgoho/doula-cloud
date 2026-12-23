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
		heading?: string;
		children: Snippet;
	}

	let { heading, children }: Properties = $props();
</script>

<section class="first">
	<stack-l class="pitch">
		{#if heading}<h2>{heading}</h2>{/if}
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

	h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
		text-wrap: balance;
	}
</style>
