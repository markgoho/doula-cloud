<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import StepUpFields from '#lib/components/StepUpFields.svelte';
	import { freshIdToken } from '#lib/firebase.js';
	import { arePasskeysSupported, askNewPasskey, savePasskey, type PasskeyChallenge, type PasskeyList } from '#lib/passkeys.js';
	import type { Operator } from '#lib/session.js';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';

	const back = { href: resolve('/passkeys'), label: 'Back to Passkeys' };
	const signedOut = () => goto(resolve('/sign-in'));

	const confirm = new CheckAct<PasskeyChallenge>({
		onsignedout: signedOut,
		stepUp: { operator: () => page.data.operator as Operator, freshIdToken }
	});
	const save = new CheckAct<PasskeyList>({ onsignedout: signedOut });

	async function make(challenge: PasskeyChallenge) {
		if (await save.run((key) => savePasskey(challenge, key))) await invalidateAll();
	}

	async function add(event: SubmitEvent) {
		event.preventDefault();
		const challenge = await confirm.run(() => askNewPasskey());
		if (challenge) await make(challenge);
	}

	async function again(event: SubmitEvent, challenge: PasskeyChallenge) {
		event.preventDefault();
		await make(challenge);
	}
</script>

<svelte:head><title>Add a passkey – DoulaCloud operations</title></svelte:head>

{#if save.state.status === 'done'}
	<div role="status">
		<Heading level={1} text="Passkey added" focusOnAppearing />
	</div>
	<p>Sign in with it next time.</p>
	<p><Link {...back} /></p>
{:else if !arePasskeysSupported()}
	<BackLink {...back} />
	<Heading level={1} text="Add a passkey" focusOnAppearing />
	<p>This browser can't use passkeys. Try the newest Chrome, Edge, Safari or Firefox.</p>
{:else if confirm.state.status === 'done'}
	{@const challenge = confirm.state.value}
	<BackLink {...back} />
	<ErrorSummary errors={save.errors} />
	<Heading level={1} text="Save your passkey" focusOnAppearing />
	<form novalidate onsubmit={(event) => again(event, challenge)}>
		<stack-l>
			<p>Follow your browser's steps.</p>
			<Button label="Save the passkey" type="submit" loading={save.isSending} />
		</stack-l>
	</form>
{:else}
	<BackLink {...back} />
	<ErrorSummary errors={confirm.errors} />
	<Heading level={1} text="Add a passkey" focusOnAppearing />
	<form novalidate onsubmit={add}>
		<stack-l>
			<StepUpFields act={confirm} />
			<Button label="Add a passkey" type="submit" loading={confirm.isSending} />
		</stack-l>
	</form>
{/if}
