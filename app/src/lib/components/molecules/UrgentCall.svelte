<script lang="ts">
	/*
	 * The number a Practice gives its Clients for anything urgent, with the
	 * Practice's own line on when to call it (#3933), drawn the same on the
	 * portal home and in Messages. The line is text, so markup or an address
	 * in it is only its characters.
	 */
	import Link from '#lib/components/atoms/Link.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { callHref, formatPhoneNumber } from '#lib/contactDetails.js';

	interface Properties {
		phone: string;
		/**
		Left out after a loss, where the number stands alone.
		*/
		line?: string;
	}

	let { phone, line }: Properties = $props();

	const number = $derived(formatPhoneNumber(phone));
</script>

<div class="urgent">
	<Text text="For anything urgent, call" tone="variant" />
	<Link href={callHref(phone)!} label={number} ariaLabel="Call {number}" variant="outline" icon="phone-call" />
	{#if line}
		<div class="line"><Text text={line} /></div>
	{/if}
</div>

<style>
	@layer components {
		.urgent {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: var(--space-2);
			min-inline-size: 0;
			max-inline-size: 100%;
		}

		.line {
			max-inline-size: 100%;
			overflow-wrap: anywhere;
		}
	}
</style>
