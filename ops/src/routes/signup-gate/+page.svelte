<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import { page } from '$app/state';
	import { newYorkDay } from '#lib/dates.js';
	import Button from '$ui/atoms/Button.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import { CheckRead } from '#lib/checkRead.svelte.js';
	import { freshIdToken } from '#lib/firebase.js';
	import { readSignupGate, sendSignupGateOpening, type SignupGate } from '#lib/signupGate.js';
	import { type Operator } from '#lib/session.js';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import StepUpFields from '#lib/components/StepUpFields.svelte';

	const operator = $derived(page.data.operator as Operator);

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}

	const read = new CheckRead<SignupGate>(signedOut);
	const act = new CheckAct<SignupGate>({ onsignedout: signedOut, stepUp: { email: () => operator.email, freshIdToken } });
	const errors = $derived(read.state.status === 'failed' ? read.errors : act.errors);

	onMount(() => read.load(() => readSignupGate()));

	async function open(event: SubmitEvent) {
		event.preventDefault();
		await act.run((key) => sendSignupGateOpening(key));
	}
</script>

<svelte:head><title>Signup gate – DoulaCloud operations</title></svelte:head>

<ErrorSummary {errors} />

{#if act.state.status === 'done'}
	<stack-l role="status">
		<Heading level={1} text="Signup gate open" focusOnAppearing />
		<p>Anyone who signs up can now create a Practice. The Operator log shows the opening under your name.</p>
	</stack-l>
{:else if read.state.status === 'failed'}
	<Heading level={1} text="Signup gate" focusOnAppearing />
{:else if read.state.status === 'loaded'}
	{@const gate = read.state.value}
	{#if gate.openedAt}
		<stack-l>
			<Heading level={1} text="The signup gate is open" focusOnAppearing />
			<p>
				It was opened on {newYorkDay(gate.openedAt)}. Anyone who signs up can create a Practice, and the gate cannot be
				closed.
			</p>
		</stack-l>
	{:else}
		<Heading level={1} text="Check before you open the signup gate" focusOnAppearing />
		<stack-l>
			<p>
				Anyone who signs up can create a Practice, not only an address on the signup allowlist. Do this when DoulaCloud
				opens to everyone in January.
			</p>
			<p>The gate stays open for good. Nothing closes it again.</p>
		</stack-l>
		<form novalidate onsubmit={open}>
			<stack-l>
				<StepUpFields email={operator.email} {errors} bind:password={act.password} bind:code={act.code} />
				<Button label="Open the signup gate" type="submit" loading={act.isSending} />
			</stack-l>
		</form>
	{/if}
{/if}
