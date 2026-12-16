<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import Select from '$ui/atoms/Select.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import { monthName } from '../monthlyCredits.ts';

	let { action, months, month }: { action: string; months: string[]; month: string } = $props();
</script>

<form method="get" {action}>
	<div class="picker">
		<LabeledField label="Month">
			{#snippet children({ id })}
				<Select
					{id}
					name="month"
					options={months.map((option) => ({ value: option, label: monthName(option) }))}
					value={month}
					width={20}
				/>
			{/snippet}
		</LabeledField>
		<Button label="Show month" type="submit" variant="secondary" />
	</div>
</form>

<style>
	.picker {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: var(--space-2) var(--space-3);
	}
</style>
