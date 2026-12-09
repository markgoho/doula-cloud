<script lang="ts">
	import { paymentMethodOptions, type PaymentMethod } from '#lib/invoice.js';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';

	let method = $state<PaymentMethod | undefined>();
	let received = $state('2027-01-12');
	let fromWeek = $state('12');
	let toWeek = $state('40');
</script>

<stack-l space="var(--space-6)">
	<h1>Field row</h1>

	<section>
		<h2>A date beside a few answers</h2>
		<p>
			Short fields on one line, each as wide as its own content, wrapping between fields where the
			container is narrow.
		</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<FieldRow>
				<LabeledField id="demo-date" label="Date received">
					{#snippet children({ id, describedBy, invalid })}
						<TextInput {id} {describedBy} {invalid} type="date" value={received} onInput={(value) => (received = value)} />
					{/snippet}
				</LabeledField>
				<RadioGroup
					legend="Method"
					name="demo-field-row-method"
					options={paymentMethodOptions}
					value={method}
					isInline
					onChange={(value) => (method = value)}
				/>
			</FieldRow>
		</StackedForm>
	</section>

	<section>
		<h2>Two numbers</h2>
		<FieldRow>
			<LabeledField id="demo-from" label="From week" width={2}>
				{#snippet children({ id, describedBy, invalid, width })}
					<TextInput {id} {describedBy} {invalid} {width} type="number" value={fromWeek} onInput={(value) => (fromWeek = value)} />
				{/snippet}
			</LabeledField>
			<LabeledField id="demo-to" label="To week" width={2}>
				{#snippet children({ id, describedBy, invalid, width })}
					<TextInput {id} {describedBy} {invalid} {width} type="number" value={toWeek} onInput={(value) => (toWeek = value)} />
				{/snippet}
			</LabeledField>
		</FieldRow>
	</section>
</stack-l>
