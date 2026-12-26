<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import JoinedChoices from '#lib/components/molecules/JoinedChoices.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';

	let kind = $state<'birth' | 'postpartum'>('birth');
	let days = $state<('mon' | 'wed' | 'fri')[]>(['mon', 'fri']);
	let isOn = $state(true);
	let isAgreed = $state(false);
	let method = $state<'check' | 'transfer' | 'cash' | 'other'>('transfer');
	let reason = $state('finished');
</script>

<stack-l space="var(--space-6)">
	<h1>Joined choices</h1>

	<p>
		The one track a pick-one question is drawn in (#3670). Four kinds of control, told apart
		with nothing chosen: does something is round and filled; pick one is one gray track divided into parts;
		pick any is separate gray pills, each with a check square; on or off at once is the switch.
	</p>

	<section>
		<h2>The four kinds side by side</h2>
		<stack-l space="var(--space-5)">
			<Button label="Save" onClick={() => {}} />
			<RadioGroup legend="Kind of care" options={[{ value: 'birth', label: 'Birth' }, { value: 'postpartum', label: 'Postpartum' }]} value={kind} onChange={(value) => (kind = value)} />
			<CheckboxGroup
				legend="Days"
				options={[
					{ value: 'mon', label: 'Mon' },
					{ value: 'wed', label: 'Wed' },
					{ value: 'fri', label: 'Fri' }
				]}
				value={days}
				onChange={(value) => (days = value)}
			/>
			<LabeledField label="Request link" orientation="inline">
				{#snippet children(control)}
					<Checkbox variant="toggle" checked={isOn} onChange={(value) => (isOn = value)} {...control} />
				{/snippet}
			</LabeledField>
			<LabeledField label="I have read this and agree to it" orientation="inline">
				{#snippet children(control)}
					<Checkbox checked={isAgreed} onChange={(value) => (isAgreed = value)} {...control} />
				{/snippet}
			</LabeledField>
		</stack-l>
	</section>

	<section>
		<h2>Short answers in a row, wrapping inside the track</h2>
		<RadioGroup
			legend="Method"
			options={[
				{ value: 'check', label: 'Check' },
				{ value: 'transfer', label: 'Bank transfer' },
				{ value: 'cash', label: 'Cash' },
				{ value: 'other', label: 'Other' }
			]}
			value={method}
			onChange={(value) => (method = value)}
		/>
	</section>

	<section>
		<h2>Long answers stack</h2>
		<RadioGroup
			legend="Reason"
			options={[
				{ value: 'finished', label: 'The care finished as agreed' },
				{ value: 'stopped', label: 'The Client chose to stop' },
				{ value: 'moved', label: 'The Client moved to another provider' }
			]}
			value={reason}
			onChange={(value) => (reason = value)}
		/>
	</section>

	<section>
		<h2>Links as parts</h2>
		<JoinedChoices isRow label="Which Clients">
			{#each ['everyone', 'care', 'notyet', 'past'] as item (item)}
				<Link
					href="#{item}"
					label={{ everyone: 'Everyone 19', care: 'In care 8', notyet: 'Not yet 4', past: 'Past 7' }[item]!}
					variant="part"
					current={item === 'everyone'}
				/>
			{/each}
		</JoinedChoices>
	</section>

	<section>
		<h2>Links as boxes</h2>
		<stack-l space="var(--space-3)">
			<Link href="#owes" label="Owes money" variant="box" pressed={true} />
			<Link href="#unsigned" label="Contract unsigned" variant="box" pressed={false} />
		</stack-l>
	</section>
</stack-l>
