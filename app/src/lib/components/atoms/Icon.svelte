<script lang="ts">
	import type { IconName } from './Icon/manifest.js';

	// Self-hosted per issue #96 -- eagerly bundles the generated icon
	// modules produced by `bun run sync-icons`, keyed by file path.
	const iconModules = import.meta.glob<{ regular: string; fill: string }>(
		'./Icon/generated/*.ts',
		{ eager: true }
	);

	interface Properties {
		name: IconName;
		size?: number;
		label?: string;
		/**
		`fill` is for the current place and for a status; everything at rest is `regular` (#3627). `dots-three` has no fill worth drawing (Phosphor's is a solid bar), so it stays `regular`.
		*/
		weight?: 'regular' | 'fill';
	}

	let { name, size = 24, label, weight = 'regular' }: Properties = $props();

	const NO_FILL: readonly IconName[] = ['dots-three'];

	const innerMarkup = $derived(iconModules[`./Icon/generated/${name}.ts`]![NO_FILL.includes(name) ? 'regular' : weight]); // every IconName has a generated module
</script>

<svg
	viewBox="0 0 256 256"
	width={size}
	height={size}
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
	focusable="false"
	><!-- eslint-disable-line svelte/no-at-html-tags -- innerMarkup is repo-committed SVG markup bundled at build time via import.meta.glob, never user input -->{@html innerMarkup}</svg
>

<style>
	@layer components {
		/* `flex: none` (#1743): the caller asked for `size`, and an icon
		   drawn narrower than that is a smudge, not a smaller icon. As a
		   flex item it would otherwise give up its own width first beside
		   content that needs more room, which also hid two layouts that did
		   not fit from the continuum and floor sweeps. */
		svg {
			display: inline-block;
			flex: none;
			vertical-align: middle;
			fill: currentColor;
		}
	}
</style>
