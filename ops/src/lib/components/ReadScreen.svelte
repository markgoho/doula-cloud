<!-- A screen drawn from one read: its content once loaded, or its heading and why the read failed. -->
<script lang="ts" generics="T">
	import { onMount, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Heading from '$ui/atoms/Heading.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import type { Outcome } from '../act.ts';
	import { CheckRead } from '../checkRead.svelte.ts';

	let { title, load, children }: { title: string; load: () => Promise<Outcome<T>>; children: Snippet<[T]> } = $props();

	const read = new CheckRead<T>(() => goto(resolve('/sign-in')));

	onMount(() => read.load(() => load()));
</script>

{#if read.state.status === 'failed'}
	<ErrorSummary errors={read.errors} />
	<Heading level={1} text={title} />
{:else if read.state.status === 'loaded'}
	{@render children(read.state.value)}
{/if}
