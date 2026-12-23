<script lang="ts">
	import AmountField from '#lib/components/molecules/AmountField.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';

	let hours = $state('24');
	let rate = $state('45.00');
	let price = $state('12500.00');
	let refused = $state('');
</script>

<stack-l space="var(--space-6)">
	<h1>Amount field</h1>

	<section>
		<h2>Hours and dollars</h2>
		<FieldRow>
			<AmountField id="demo-hours" label="Hours" unit="hours" value={hours} onInput={(value) => (hours = value)} />
			<AmountField id="demo-rate" label="Hourly rate" unit="dollars" isHintHidden value={rate} onInput={(value) => (rate = value)} />
		</FieldRow>
	</section>

	<section>
		<h2>Dollars, on its own</h2>
		<AmountField id="demo-price" label="Birth rate" unit="dollars" value={price} onInput={(value) => (price = value)} />
	</section>

	<section>
		<h2>Refused</h2>
		<AmountField
			id="demo-refused"
			label="Postpartum hours included with a birth (optional)"
			unit="hours"
			value={refused}
			error="Enter the postpartum hours included with a birth, to the nearest quarter of an hour"
			onInput={(value) => (refused = value)}
		/>
	</section>
</stack-l>
