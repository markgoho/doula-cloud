<script lang="ts">
	import ChoiceGroup from '$ui/molecules/ChoiceGroup.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import TotpCodeField from '$ui/molecules/TotpCodeField.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import type { FormError } from '../authRefusal.ts';
	import { STEP_UP_CODE_FIELD, STEP_UP_PASSWORD_FIELD } from '../stepUp.ts';

	let {
		errors,
		password = $bindable(''),
		code = $bindable('')
	}: { errors: FormError[]; password?: string; code?: string } = $props();

	const errorFor = (field: string) => errors.find((error) => error.targetId === field)?.message;
</script>

<ChoiceGroup
	name="step-up"
	legend="Confirm it is you"
	hint="This act needs a new code, even though you are signed in."
>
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
