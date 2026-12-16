<script lang="ts">
	import Link from '$ui/atoms/Link.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import { page } from '$app/state';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import Button from '$ui/atoms/Button.svelte';
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import {
		ADDRESS_FIELD,
		addressErrors,
		FOR_TESTING_FIELD,
		FOR_TESTING_TARGET,
		sendSignupAddress,
		type ForTestingAnswer,
		type SignupAddressResult
	} from '#lib/signupAllowlist.js';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import RadioGroup from '$ui/molecules/RadioGroup.svelte';
	import SummaryList from '$ui/molecules/SummaryList.svelte';

	// One step at a time, and the answer only once there is one to show.
	type Screen = { step: 'answers' } | { step: 'check' } | { step: 'done'; result: SignupAddressResult };

	let screen = $state<Screen>({ step: 'answers' });
	let address = $state('');
	let forTesting = $state<ForTestingAnswer | undefined>();

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}

	const act = new CheckAct<SignupAddressResult>({ onsignedout: signedOut });

	const stored = $derived(address.trim().toLowerCase());
	const errorFor = (field: string) => act.errors.find((error) => error.targetId === field)?.message;

	async function show(next: Screen, focus?: string) {
		screen = next;
		await tick();
		if (focus) document.querySelector<HTMLElement>(`#${focus}`)?.focus();
	}

	async function continueToCheck(event: SubmitEvent) {
		event.preventDefault();
		const errors = addressErrors(address, forTesting);
		if (errors.length > 0) return act.refuse(errors);
		act.renew();
		await show({ step: 'check' });
	}

	async function add(event: SubmitEvent) {
		event.preventDefault();
		const result = await act.run((key) => sendSignupAddress(address, forTesting === 'yes', key));
		if (result) return show({ step: 'done', result });
		if (act.errors.some((error) => error.targetId === ADDRESS_FIELD)) await show({ step: 'answers' }, ADDRESS_FIELD);
	}

	async function addAnother(event: MouseEvent) {
		event.preventDefault();
		address = '';
		forTesting = undefined;
		act.renew();
		await show({ step: 'answers' }, ADDRESS_FIELD);
	}
</script>

<svelte:head><title>Signup allowlist – DoulaCloud operations</title></svelte:head>

<ErrorSummary errors={act.errors} />

{#if screen.step === 'done'}
	<stack-l role="status">
		<Heading level={1} text="Address added" focusOnAppearing />
		<p>
			{#if screen.result.forTesting}
				{screen.result.address} is on the signup allowlist for testing. A Practice that signs up with this address is for
				testing, and never appears on doula.cloud. The Operator log shows the add under your name.
			{:else}
				{screen.result.address} is on the signup allowlist. A doula who signs up with this address can now create a
				Practice. The Operator log shows the add under your name.
			{/if}
		</p>
	</stack-l>
	<p><Link href={resolve('/signup-allowlist')} label="Add another address" onClick={addAnother} /></p>
{:else if screen.step === 'check'}
	<Heading level={1} text="Check the address before you add it" focusOnAppearing />
	<SummaryList
		rows={[
			{ label: 'Email address', value: stored, changes: 'email address', onchange: () => show({ step: 'answers' }, ADDRESS_FIELD) },
			{
				label: 'For a test Practice',
				value: forTesting === 'yes' ? 'Yes' : 'No',
				changes: 'whether it is for a test Practice',
				onchange: () => show({ step: 'answers' }, `${FOR_TESTING_FIELD}-${forTesting ?? 'yes'}`)
			}
		]}
	>
		{#snippet action(row, describedBy)}
			<Button variant="link" label="Change" {describedBy} onClick={row.onchange} />
		{/snippet}
	</SummaryList>
	<form novalidate onsubmit={add}>
		<stack-l>
			<p>
				A doula who signs up with this address can create a Practice before January. An address cannot be taken off
				the list once it is added.
			</p>
			<Button label="Add the address" type="submit" loading={act.isSending} />
		</stack-l>
	</form>
{:else if page.data.operator}
	<Heading level={1} text="Add an address to the signup allowlist" focusOnAppearing />
	<form novalidate onsubmit={continueToCheck}>
		<stack-l>
			<LabeledField id={ADDRESS_FIELD} label="Email address" hint="The address the doula will sign up with. Add it once you have spoken with the doula." error={errorFor(ADDRESS_FIELD)}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						type="email"
						autocomplete="off"
						value={address}
						onInput={(next) => (address = next)}
					/>
				{/snippet}
			</LabeledField>
			<RadioGroup
				name={FOR_TESTING_FIELD}
				legend="Is the address for a test Practice?"
				hint="A test Practice never appears on doula.cloud."
				options={[
					{ value: 'yes', label: 'Yes' },
					{ value: 'no', label: 'No' }
				]}
				value={forTesting}
				onChange={(next) => (forTesting = next)}
				error={errorFor(FOR_TESTING_TARGET)}
			/>
			<Button label="Continue" type="submit" />
		</stack-l>
	</form>
{/if}
