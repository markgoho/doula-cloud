<script lang="ts">
	// The app's stylesheet, whole: the same fonts, reset, tokens (both
	// themes), base and layout primitives, by import rather than by a copy
	// of the palette that has to be kept in step by hand -- which is what
	// the Hugo layouts carried, because Hugo had no asset pipeline.
	import '../../../app/src/lib/styles/app.css';
	import { page } from '$app/state';
	import SiteFooter from '#lib/components/SiteFooter.svelte';
	import SiteHeader from '#lib/components/SiteHeader.svelte';
	import { utmLinksScriptElement } from '#lib/utmLinks.js';

	let { children } = $props();

	// A Practice's own page, /p/<slug>, is that Practice's and not a place
	// to browse the site from.
	const isPracticePage = $derived(page.url.pathname.startsWith('/p/'));

	// /ask keeps its box and its questions in view, so with the header it
	// fills the window exactly, and the footer is below that.
	const isFilled = $derived(page.url.pathname === '/ask');

	// Help has pictures of whole screens to show, so it takes the window's width, and the bars above and below it line up with it.
	const isFullWidth = $derived(page.url.pathname === '/help' || page.url.pathname.startsWith('/help/'));
</script>

<!-- Pirsch's tag, verbatim from #392, on every page (ADR-0016). -->
<svelte:head>
	<script defer src="https://api.pirsch.io/pa.js" id="pianjs" data-code="MbvnhdqLauluFOdAKiUtNuHisLThCYam"></script>
</svelte:head>

<div class:is-full-width={isFullWidth}>
	<div class={{ filled: isFilled }}>
		<SiteHeader hasSections={!isPracticePage} />

		{@render children()}
	</div>

	<!-- Every page's one contentinfo landmark, with the links to the Terms of
	     Service and the Privacy Policy (#1556). -->
	<SiteFooter />
</div>

<!-- After every link on the page, which the script rewrites (ADR-0082). -->
<!-- eslint-disable-next-line svelte/no-at-html-tags -- a fixed string of our own, not visitor input -->
{@html utmLinksScriptElement}

<style>
	div {
		display: contents;
	}

	.is-full-width {
		--page-wide: 100%;
	}

	/* The least height is what the header, the box, and a few lines of an
	   answer need. In a shorter window the page scrolls. */
	.filled {
		display: flex;
		flex-direction: column;
		block-size: 100dvh;
		/* tokens:ignore -- the one screen this tall, and no step on the scale is */
		min-block-size: 34rem;
	}
</style>
