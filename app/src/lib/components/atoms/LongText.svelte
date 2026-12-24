<script lang="ts">
	import Button from './Button.svelte';

	interface Properties {
		/**
		 * Words a person typed, drawn as text with their own line breaks.
		 */
		text: string;
	}

	let { text }: Properties = $props();

	let isOpen = $state(false);
	let isClipped = $state(false);

	function watchClip(element: HTMLElement) {
		const observer = new ResizeObserver(() => {
			if (!isOpen) isClipped = element.scrollHeight > element.clientHeight + 1;
		});
		observer.observe(element);
		return () => observer.disconnect();
	}
</script>

<div>
	{#key text}
		<p dir="auto" class:clamped={!isOpen} {@attach watchClip}>{text}</p>
	{/key}
	{#if isClipped}
		<Button label={isOpen ? 'Show less' : 'Read more'} variant="link" expanded={isOpen} onClick={() => (isOpen = !isOpen)} />
	{/if}
</div>

<style>
	@layer components {
		p {
			margin: 0;
			max-inline-size: var(--measure);
			font-weight: var(--text-body-weight);
			overflow-wrap: anywhere;
			white-space: pre-line;
		}

		.clamped {
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 4;
			line-clamp: 4;
			overflow: hidden;
		}
	}
</style>
