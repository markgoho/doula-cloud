<script lang="ts">
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import FilterRow from '#lib/components/molecules/FilterRow.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';

	const action = '/style-guide/filter-row';
	const days = [
		{ value: 'tonight', label: 'Tonight' },
		{ value: '7', label: 'Next 7 days' },
		{ value: '30', label: 'Next 30 days' },
		{ value: 'choose', label: 'Choose days' }
	];
	const doulas = [
		{ value: '', label: 'Any Doula' },
		{ value: 'staff-1', label: 'Marisol Terrazas-Whitfield' },
		{ value: 'staff-2', label: 'Bo Ng' }
	];

	function stay(event: SubmitEvent) {
		event.preventDefault();
	}
</script>

{#snippet search()}
	<TextInput pill ariaLabel="Find a Client" type="search" value="" onInput={() => {}} />
{/snippet}

{#snippet more()}
	<LabeledField label="Mine" orientation="inline">
		{#snippet children(control)}
			<Checkbox name="mine" value="true" checked={false} onChange={() => {}} {...control} />
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet typed()}
	<DateRangeFields from="2026-12-16" to="2027-01-14" />
{/snippet}

<stack-l space="var(--space-6)">
	<h1>Filter row</h1>
	<p>
		The one quiet row that narrows a list: pills that act at once, a select for days or for a Doula (each drawn only where the data holds a
		choice), then "More filters" for the rest. A real GET form, so it still works with no script.
	</p>

	<section>
		<h2>Pills, a select and a fold</h2>
		<FilterRow {action} onSubmit={stay} label="Which births" status="Dec 16 to Jan 14" {more}>
			<Select pill ariaLabel="Days" name="days" options={days} value="30" />
			<Select pill ariaLabel="Doula" name="doula" options={doulas} value="" />
			<Link href={action} label="Needing cover" variant="chip" current={false} onClick={(event) => event.preventDefault()} />
		</FilterRow>
	</section>

	<section>
		<h2>A search, a filter on and the fold open</h2>
		<FilterRow {action} onSubmit={stay} label="Which Clients" {search} {more} moreCount={1} clearHref={action}>
			<Link href={action} label="Current" variant="chip" current onClick={(event) => event.preventDefault()} />
			<Link href={action} label="Needs you" variant="chip" current={false} onClick={(event) => event.preventDefault()} />
			<Link href={action} label="Past" variant="chip" current={false} onClick={(event) => event.preventDefault()} />
		</FilterRow>
	</section>

	<section>
		<h2>Typed days wait for Apply</h2>
		<FilterRow {action} onSubmit={stay} label="Which births" {more} {typed}>
			<Select pill ariaLabel="Days" name="days" options={days} value="choose" />
		</FilterRow>
	</section>

	<section>
		<h2>Pills only</h2>
		<FilterRow {action} onSubmit={stay} label="Which Visits">
			<Link href={action} label="Mine" variant="chip" current={false} onClick={(event) => event.preventDefault()} />
			<Link href={action} label="Needs a Doula" variant="chip" current onClick={(event) => event.preventDefault()} />
		</FilterRow>
	</section>
</stack-l>
