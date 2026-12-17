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

	const dueOptions = [
		{ value: '', label: 'Due any time' },
		{ value: '2027-03', label: 'Due March 2027' }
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

{#snippet picks()}
	<Link href={action} label="Current" variant="chip" current onClick={(event) => event.preventDefault()} />
	<Link href={action} label="Needs you" variant="chip" current={false} onClick={(event) => event.preventDefault()} />
	<Link href={action} label="No work yet" variant="chip" current={false} onClick={(event) => event.preventDefault()} />
	<Link href={action} label="Past" variant="chip" current={false} onClick={(event) => event.preventDefault()} />
{/snippet}

{#snippet switchesOff()}
	<Link href={action} label="Owes money" variant="chip" pressed={false} onClick={(event) => event.preventDefault()} />
	<Link href={action} label="No Contract" variant="chip" pressed={false} onClick={(event) => event.preventDefault()} />
	<Link href={action} label="Mine" variant="chip" pressed={false} onClick={(event) => event.preventDefault()} />
	<Select pill ariaLabel="Doula" name="doula" options={doulas} value="" />
	<Select pill ariaLabel="Due" name="due" options={dueOptions} value="" />
{/snippet}

{#snippet switchesOn()}
	<Link href={action} label="Owes money" variant="chip" pressed onClick={(event) => event.preventDefault()} />
	<Link href={action} label="No Contract" variant="chip" pressed onClick={(event) => event.preventDefault()} />
	<Link href={action} label="Mine" variant="chip" pressed onClick={(event) => event.preventDefault()} />
	<Select pill ariaLabel="Doula" name="doula" options={doulas} value="staff-2" />
	<Select pill ariaLabel="Due" name="due" options={dueOptions} value="2027-03" />
{/snippet}

{#snippet slots()}
	{#each ['Owes money', 'No Contract', 'Mine', 'Doula', 'Due'] as name (name)}
		<span style:inline-size="8.1rem"><Link href={action} label={name} variant="chip" pressed={false} onClick={(event) => event.preventDefault()} /></span>
	{/each}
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
		<h2>Five controls, each in a slot of one width</h2>
		<FilterRow {action} onSubmit={stay} label="Which Clients" narrow={slots} />
	</section>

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
		<h2>One choice and what narrows it: nothing moves when a switch is on</h2>
		<p>
			The same row twice, with every switch off and then on. A chip that is on takes the tint and a ring inside its box, so its size and
			place do not change, and it is announced as a pressed button. From 43rem of the row's width the switches sit in the row; under that
			they fold behind "Filters", which counts the ones that are on.
		</p>
		<FilterRow {action} onSubmit={stay} label="Which Clients" {search} {picks} narrow={switchesOff} />
		<FilterRow {action} onSubmit={stay} label="Which Clients" {search} {picks} narrow={switchesOn} narrowCount={5} />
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
