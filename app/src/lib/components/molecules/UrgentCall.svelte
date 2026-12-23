<script lang="ts">
	/*
	 * 911 for an emergency, always (#4241), and under it the number a Practice
	 * gives its Clients for anything urgent, with the Practice's own line on
	 * when to call it (#3933), drawn the same on the portal home and in
	 * Messages. The line is text, so markup or an address in it is only its
	 * characters.
	 */
	import Link from '#lib/components/atoms/Link.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { EMERGENCY_CALL_HREF, callHref, formatPhoneNumber } from '#lib/contactDetails.js';

	interface Properties {
		/**
		Left out where the Practice set no number: 911 stands alone.
		*/
		phone?: string;
		/**
		Left out after a loss, where the number stands alone.
		*/
		line?: string;
	}

	let { phone, line }: Properties = $props();
</script>

<div class="calls">
	<Link href={EMERGENCY_CALL_HREF} label="In an emergency, call 911" />
	{#if phone}
		{@const number = formatPhoneNumber(phone)}
		<div class="urgent">
			<Text text="For anything urgent, call" tone="variant" />
			<Link href={callHref(phone)!} label={number} ariaLabel="Call {number}" variant="outline" icon="phone-call" />
			{#if line}
				<div class="line"><Text text={line} /></div>
			{/if}
		</div>
	{/if}
</div>

<style>
	@layer components {
		.calls,
		.urgent {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			min-inline-size: 0;
			max-inline-size: 100%;
		}

		.calls {
			gap: var(--space-4);
		}

		.urgent {
			gap: var(--space-2);
		}

		.line {
			max-inline-size: 100%;
			overflow-wrap: anywhere;
		}
	}
</style>
