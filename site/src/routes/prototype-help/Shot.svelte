<!-- PROTOTYPE (#4304): one screenshot, its caption, and its text alternative. -->
<script lang="ts">
	const files = import.meta.glob<string>('./shots/*.webp', { eager: true, query: '?url', import: 'default' });
	let { name, alt, caption, isWhole = false }: { name: string; alt: string; caption?: string; isWhole?: boolean } = $props();
</script>

<figure class:whole={isWhole}>
	<img src={files[`./shots/${name}.webp`]} {alt} />
	{#if caption}<figcaption>{caption}</figcaption>{/if}
</figure>

<style>
	figure {
		margin: 0;
		/* A part is shot 544 wide, so it is never drawn larger than life. */
		max-inline-size: 34rem;
	}
	.whole { max-inline-size: none; }
	img {
		display: block;
		inline-size: 100%;
		block-size: auto;
		border: 1px solid var(--color-outline-variant);
		border-radius: var(--radius-card);
	}
	figcaption {
		margin-block-start: var(--space-2);
		color: var(--color-on-surface-muted);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}
</style>
