<script lang="ts">
	import { onMount } from 'svelte';
	import favicon from '#lib/assets/favicon.svg';
	import { registerLayoutPrimitives } from '#lib/primitives/index.js';
	import UnsentAtSignOut from '#lib/components/UnsentAtSignOut.svelte';
	import RouteAnnouncer from '#lib/components/RouteAnnouncer.svelte';
	import '#lib/styles/app.css';

	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { dev } from '$app/env';
	import { updated } from '$app/state';
	import { skewReloadHref } from '#lib/versionSkew.js';
	import { poppedRedirectHref } from '#lib/poppedRedirect.js';
	import { reloadRestoredPage } from '#lib/restoredPage.js';
	import { followOtherTabs } from '#lib/sessionTabs.js';
	import { forgetEndedCopy } from '#lib/deviceStore.js';
	import { startServiceWorker } from '#lib/startServiceWorker.js';

	let { children } = $props();

	// Before the page is drawn, never in onMount: a child's mount runs first, and
	// a page that measures itself there would read the frame's default width (#4661).
	registerLayoutPrimitives();

	beforeNavigate((navigation) => {
		const href = skewReloadHref(updated.current, navigation);
		if (href) location.assign(href);
	});

	afterNavigate((navigation) => {
		const href = poppedRedirectHref(navigation, location.href);
		if (href) void goto(href, { replace: true, reset: false });
	});

	onMount(() => {
		reloadRestoredPage(globalThis);
		void forgetEndedCopy();
		if (!dev) void startServiceWorker(navigator, () => void updated.check());
		return followOtherTabs(globalThis);
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}

<UnsentAtSignOut />
<RouteAnnouncer />
