<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import StepUpFields from '#lib/components/StepUpFields.svelte';
	import { freshIdToken } from '#lib/firebase.js';
	import {
		arePasskeysSupported,
		askNewPasskey,
		PASSKEY_NAME_FIELD,
		passkeyNameErrors,
		savePasskey,
		type PasskeyChallenge,
		type PasskeyList
	} from '#lib/passkeys.js';
	import type { Operator } from '#lib/session.js';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';

	const back = { href: resolve('/passkeys'), label: 'Back to Passkeys' };
	const signedOut = () => goto(resolve('/sign-in'));

	const confirm = new CheckAct<PasskeyChallenge>({
		onsignedout: signedOut,
		stepUp: { operator: () => page.data.operator as Operator, freshIdToken }
	});
	const save = new CheckAct<PasskeyList>({ onsignedout: signedOut });

	let name = $state('');

	const nameError = $derived(confirm.errors.find((error) => error.targetId === PASSKEY_NAME_FIELD)?.message);

	async function start(event: SubmitEvent) {
		event.preventDefault();
		const errors = passkeyNameErrors(name);
		if (errors.length > 0) return confirm.refuse(errors);
		await confirm.run(() => askNewPasskey());
	}

	async function finish(event: SubmitEvent, challenge: PasskeyChallenge) {
		event.preventDefault();
		if (await save.run((key) => savePasskey(challenge, name, key))) await invalidateAll();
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
	<Heading level={1} text="Save {name.trim()}" focusOnAppearing />
	<form novalidate onsubmit={(event) => finish(event, challenge)}>
		<stack-l>
			<p>Your browser asks where to keep it. A password manager puts it on every computer you use.</p>
			<Button label="Save the passkey" type="submit" loading={save.isSending} />
		</stack-l>
	</form>
{:else}
	<BackLink {...back} />
	<ErrorSummary errors={confirm.errors} />
	<Heading level={1} text="Add a passkey" focusOnAppearing />
	<form novalidate onsubmit={start}>
		<stack-l>
			<LabeledField id={PASSKEY_NAME_FIELD} label="Name" hint="Where you keep it, like Google Password Manager." error={nameError}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput {id} {describedBy} {invalid} autocomplete="off" value={name} onInput={(next) => (name = next)} />
				{/snippet}
			</LabeledField>
			<StepUpFields act={confirm} />
			<Button label="Continue" type="submit" loading={confirm.isSending} />
		</stack-l>
	</form>
{/if}
