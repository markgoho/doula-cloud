<script lang="ts">
	/*
	 * The page's `<h1>` over what stands in for a page whose read has not
	 * landed: the Notice that says it failed, or the Skeleton while it
	 * loads (#480). Templates draw it inside their own frame; it draws
	 * none.
	 */
	import { orReload } from '#lib/readWords.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import { isInPanel } from '#lib/panelContext.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import PageHeader from './PageHeader.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import type { PageReadState } from '#lib/pageRead.svelte.js';
	import type { Properties } from './PageReadPending.types.js';

	let { title, read, skeleton, inHeaderRow = false }: Properties = $props();

	const isInsidePanel = isInPanel();
</script>

{#if inHeaderRow}
	<PageHeader {title} />
{:else}
	<Heading level={isInsidePanel ? 2 : 1} variant={isInsidePanel ? 'section' : 'page'} text={title} />
{/if}
{#if read.status === 'failed'}
	<Notice variant="error" message={orReload(read.message)} />
{:else}
	<Skeleton variant={skeleton} lines={6} label={read.label} />
{/if}
