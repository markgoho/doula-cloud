<script lang="ts">
	import ChoiceGroup from '$ui/molecules/ChoiceGroup.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import TotpCodeField from '$ui/molecules/TotpCodeField.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import type { FormError } from '../authRefusal.ts';
	import { STEP_UP_CODE_FIELD, STEP_UP_PASSWORD_FIELD } from '../stepUp.ts';

	let {
		email,
		errors,
		password = $bindable(''),
		code = $bindable('')
	}: {
		/**
		The signed-in operator's. The browser takes the text field before a
		password for the username, and fills it, unless a username is named.
		*/
		email: string;
		errors: FormError[];
		password?: string;
		code?: string;
	} = $props();

	const errorFor = (field: string) => errors.find((error) => error.targetId === field)?.message;
</script>

<ChoiceGroup
	name="step-up"
	legend="Confirm it is you"
	hint="This act needs a new code, even though you are signed in."
>
	<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a field nobody sees or types in, as on the app's reset-password page: TextInput is a visible, labeled control -->
	<input type="email" autocomplete="username" value={email} hidden />
	<stack-l>
		<LabeledField id={STEP_UP_PASSWORD_FIELD} label="Password" error={errorFor(STEP_UP_PASSWORD_FIELD)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					type="password"
					autocomplete="current-password"
					value={password}
					onInput={(next) => (password = next)}
				/>
			{/snippet}
		</LabeledField>
		<TotpCodeField
			id={STEP_UP_CODE_FIELD}
			value={code}
			onInput={(next) => (code = next)}
			error={errorFor(STEP_UP_CODE_FIELD)}
		/>
	</stack-l>
</ChoiceGroup>
