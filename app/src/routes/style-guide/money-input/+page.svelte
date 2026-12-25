<script lang="ts">
	import MoneyInput from '#lib/components/atoms/MoneyInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';

	let fee = $state('2,500.00');
	let refused = $state('0');
</script>

<stack-l space="var(--space-6)">
	<h1>Money input</h1>

	<section>
		<h2>An amount in dollars</h2>
		<LabeledField label="Fee (USD)" width={10}>
			{#snippet children({ id, describedBy, invalid, width })}
				<MoneyInput {id} {describedBy} {invalid} {width} value={fee} onInput={(value) => (fee = value)} />
			{/snippet}
		</LabeledField>
	</section>

	<section>
		<h2>Refused</h2>
		<LabeledField
			label="Amount to refund (USD)"
			hint="Up to $1,250.50 is left to refund on this payment."
			error="Enter an amount to refund greater than $0.00"
			width={10}
		>
			{#snippet children({ id, describedBy, invalid, width })}
				<MoneyInput {id} {describedBy} {invalid} {width} value={refused} onInput={(value) => (refused = value)} />
			{/snippet}
		</LabeledField>
	</section>
</stack-l>
