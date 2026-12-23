<script lang="ts">
	import { tick } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import type { MessagesSection } from './messagesSection.svelte.js';

	let { section }: { section: Pick<MessagesSection, 'messages' | 'hasEarlier' | 'showEarlier'> } = $props();

	// Focus goes to the first Message it brings in, so a keyboard or screen-reader reader carries on from there.
	async function showAll() {
		const firstBefore = section.messages[0]?.messageId;
		await section.showEarlier();
		await tick();
		if (section.messages[0]?.messageId !== firstBefore) document.querySelector<HTMLElement>('#messages li.message')?.focus();
	}
</script>

{#if section.hasEarlier}
	<Button label="All messages" variant="link" onClick={showAll} />
{/if}
