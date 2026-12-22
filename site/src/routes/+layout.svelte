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
</script>

<SiteHeader hasSections={!isPracticePage} />

{@render children()}

<!-- Every page's one contentinfo landmark, with the links to the Terms of
     Service and the Privacy Policy (#1556). -->
<SiteFooter />

<!-- After every link on the page, which the script rewrites. -->
<!-- eslint-disable-next-line svelte/no-at-html-tags -- a fixed string of our own, not visitor input -->
{@html utmLinksScriptElement}
