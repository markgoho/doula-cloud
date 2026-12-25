<!-- How the operator confirms one act: with a passkey, or with the password and a code. -->
<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import ChoiceGroup from '$ui/molecules/ChoiceGroup.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import TotpCodeField from '$ui/molecules/TotpCodeField.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import type { CheckAct } from '../checkAct.svelte.ts';
	import { STEP_UP_CODE_FIELD, STEP_UP_PASSWORD_FIELD } from '../stepUp.ts';

	let { act }: { act: CheckAct<unknown> } = $props();

	const errorFor = (field: string) => act.errors.find((error) => error.targetId === field)?.message;
</script>

{#if act.usesPasskey}
	<stack-l space="var(--space-2)">
		<p>Your passkey confirms it is you.</p>
		<div><Button label="Use your password and a code" variant="link" onClick={() => act.confirmWith('password')} /></div>
	</stack-l>
{:else}
	<ChoiceGroup
		name="step-up"
		legend="Confirm it is you"
		hint="This act needs a new code, even though you are signed in."
	>
		<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a field nobody sees or types in, as on the app's reset-password page: TextInput is a visible, labeled control -->
		<input type="email" autocomplete="username" value={act.operator?.email} hidden />
		<stack-l>
			<LabeledField id={STEP_UP_PASSWORD_FIELD} label="Password" error={errorFor(STEP_UP_PASSWORD_FIELD)}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						type="password"
						autocomplete="current-password"
						value={act.password}
						onInput={(next) => (act.password = next)}
					/>
				{/snippet}
			</LabeledField>
			<TotpCodeField
				id={STEP_UP_CODE_FIELD}
				value={act.code}
				onInput={(next) => (act.code = next)}
				error={errorFor(STEP_UP_CODE_FIELD)}
			/>
		</stack-l>
	</ChoiceGroup>
	{#if act.hasPasskey}
		<div><Button label="Use your passkey" variant="link" onClick={() => act.confirmWith('passkey')} /></div>
	{/if}
{/if}
