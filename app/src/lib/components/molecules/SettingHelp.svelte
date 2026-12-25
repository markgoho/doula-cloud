<script lang="ts">
	/*
	 * The one help block a Settings panel may end with (#4345): three
	 * sentences and 50 words at most, Voice rule 10's one exception. `href`
	 * is the setting's own page of Help (`settingHelpHref`, #4677), and is
	 * left out where Help has none, such as a setting behind a Flag.
	 */
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import { isInPanel } from '#lib/panelContext.js';

	let { name, text, href }: { name: string; text: string; href?: string } = $props();

	const isInsidePanel = isInPanel();
</script>

<div>
	<Heading level={isInsidePanel ? 3 : 2} variant="card" text="About {name}" />
	<Text {text} tone="muted" />
	{#if href}<Link {href} label="Read more about {name}" />{/if}
</div>

<style>
	@layer components {
		div {
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
			min-inline-size: 0;
			max-inline-size: var(--measure);
			margin-block-start: var(--space-4);
			padding-block-start: var(--space-4);
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
			overflow-wrap: anywhere;
		}
	}
</style>
