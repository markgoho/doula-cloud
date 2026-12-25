<script lang="ts">
	// The app's stylesheet, whole: the same fonts, reset, tokens (both
	// themes), base and layout primitives, by import rather than by a copy
	// of the palette that has to be kept in step by hand -- which is what
	// the Hugo layouts carried, because Hugo had no asset pipeline.
	import '../../../app/src/lib/styles/app.css';
	import { page } from '$app/state';
	import SiteFooter from '#lib/components/SiteFooter.svelte';
	import SiteHeader from '#lib/components/SiteHeader.svelte';

	let { children } = $props();

	// A Practice's own page, /p/<slug>, is that Practice's and not a place
	// to browse the site from.
	const isPracticePage = $derived(page.url.pathname.startsWith('/p/'));
</script>

<!-- Pirsch's tag, verbatim from #392, on every page of ours (ADR-0016). A
     Practice's own pages leave it out: a person there is asking for care,
     and Pirsch signs no BAA (ADR-0046). -->
<svelte:head>
	{#if !isPracticePage}
		<script defer src="https://api.pirsch.io/pa.js" id="pianjs" data-code="MbvnhdqLauluFOdAKiUtNuHisLThCYam"></script>
	{/if}
</svelte:head>

<SiteHeader hasSections={!isPracticePage} />

{@render children()}

<!-- Every page's one contentinfo landmark, with the links to the Terms of
     Service and the Privacy Policy (#1556). -->
<SiteFooter />
