<!-- One change behind a fresh code: what it does, its fields, the code, and what it did. -->
<script lang="ts" generics="T">
	import type { Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import type { StepUpOutcome } from '../act.ts';
	import type { FormError } from '../authRefusal.ts';
	import { CheckAct } from '../checkAct.svelte.ts';
	import { freshIdToken } from '../firebase.ts';
	import type { Operator } from '../session.ts';
	import StepUpFields from './StepUpFields.svelte';

	let {
		heading,
		submitLabel,
		back,
		check = () => [],
		send,
		done,
		result: shown,
		children
	}: {
		heading: string;
		submitLabel: string;
		back: { href: string; label: string };
		/**
		What is wrong with the fields before anything is sent.
		*/
		check?: () => FormError[];
		send: (key: string) => Promise<StepUpOutcome<T>>;
		done: (value: T) => { heading: string; next?: { href: string; label: string } };
		/**
		What the change answered with, under its heading.
		*/
		result?: Snippet<[T]>;
		children: Snippet<[(field: string) => string | undefined]>;
	} = $props();

	const act = new CheckAct<T>({
		onsignedout: () => goto(resolve('/sign-in')),
		stepUp: { email: () => (page.data.operator as Operator).email, freshIdToken }
	});
	const errorFor = (field: string) => act.errors.find((error) => error.targetId === field)?.message;

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const errors = check();
		if (errors.length > 0) return act.refuse(errors);
		await act.run((key) => send(key));
	}
</script>

{#if act.state.status === 'done'}
	{@const result = done(act.state.value)}
	{@const next = result.next ?? back}
	<div role="status">
		<Heading level={1} text={result.heading} focusOnAppearing />
	</div>
	{@render shown?.(act.state.value)}
	<p><Link href={next.href} label={next.label} /></p>
{:else}
	<BackLink href={back.href} label={back.label} />
	<ErrorSummary errors={act.errors} />
	<Heading level={1} text={heading} focusOnAppearing />
	<form novalidate onsubmit={submit}>
		<stack-l>
			{@render children(errorFor)}
			<StepUpFields email={(page.data.operator as Operator).email} errors={act.errors} bind:password={act.password} bind:code={act.code} />
			<Button label={submitLabel} type="submit" loading={act.isSending} />
		</stack-l>
	</form>
{/if}
