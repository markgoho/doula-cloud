<!-- A read of one month that has ended, with an arrow to the month either side. The month on screen stays until the next one answers. -->
<script lang="ts" generics="T extends { month: string; months: string[] }">
	import { untrack, type Snippet } from 'svelte';
	import type { Outcome } from '../act.ts';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { monthName } from '../monthlyCredits.ts';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import DateStepper from '$ui/molecules/DateStepper.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	let {
		title,
		address,
		month,
		read,
		onmonth,
		onsignedout,
		children
	}: {
		title: string;
		address: string;
		month: string | undefined;
		read: (month: string | undefined) => Promise<Outcome<T>>;
		onmonth: (month: string) => void;
		onsignedout: () => void;
		children: Snippet<[T]>;
	} = $props();

	let shown = $state.raw<CheckRead<T>>();
	let latest: CheckRead<T> | undefined;

	async function open(wanted: string | undefined) {
		const next = new CheckRead<T>(() => onsignedout());
		latest = next;
		await next.load(() => read(wanted));
		// A slow answer for the month before can't replace this one.
		if (latest === next) shown = next;
	}

	$effect(() => {
		const wanted = month;
		untrack(() => void open(wanted));
	});

	// The months come newest first.
	function monthsBeside({ month: current, months }: T) {
		const at = months.indexOf(current);
		return { earlier: months[at + 1], later: months[at - 1] };
	}

	function step(event: MouseEvent, to: string | undefined) {
		event.preventDefault();
		if (to) onmonth(to);
	}
</script>

{#snippet stepper(value: T)}
	{@const { earlier, later } = monthsBeside(value)}
	<DateStepper
		label="Month"
		dates={monthName(value.month)}
		earlier={{ href: `${address}?month=${earlier ?? value.month}`, label: 'Month before', isDisabled: !earlier }}
		later={{ href: `${address}?month=${later ?? value.month}`, label: 'Month after', isDisabled: !later }}
		onStep={(event, direction) => step(event, direction === 'earlier' ? earlier : later)}
	/>
{/snippet}

<ErrorSummary errors={shown?.errors ?? []} />
<div class="head">
	<Heading level={1} text={title} />
	{#if shown?.value}{@render stepper(shown.value)}{/if}
</div>
{#if shown?.state.status === 'failed'}
	<p><Link href={address} label="Show the last month that has ended" /></p>
{/if}
{#if shown?.value}{@render children(shown.value)}{/if}

<style>
	@layer components {
		.head {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-3) var(--space-6);
		}
	}
</style>
