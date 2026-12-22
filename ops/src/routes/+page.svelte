<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { CheckRead } from '#lib/checkRead.svelte.js';
	import { noticeCount, readNotices, type ClearinghouseNotices } from '#lib/clearinghouseNotices.js';
	import type { Operator } from '#lib/session.js';

	const operator = $derived(page.data.operator as Operator);
	const notices = new CheckRead<ClearinghouseNotices>(() => goto(resolve('/sign-in')));

	onMount(() => {
		if (operator) void notices.load(() => readNotices());
	});
</script>

<svelte:head><title>DoulaCloud operations</title></svelte:head>

{#if operator}
	<ErrorSummary errors={notices.errors} />
	<Heading level={1} text="DoulaCloud operations" />
	<p>You are signed in as {operator.name} ({operator.email}).</p>
	{#if notices.value && notices.value.total > 0}
		<Link href={resolve('/stedi-notices')} label={noticeCount(notices.value.total)} />
	{/if}
{/if}
