<script lang="ts">
	import Select from '#lib/components/atoms/Select.svelte';

	/*
	 * The longest realistic value, not a representative one (ADR-0025): a
	 * Select's options are an enum, so the longest realistic option is the
	 * longest member a Practice can actually pick -- a named birth center
	 * rather than the word "Hospital".
	 */
	const options = [
		'Home',
		'Rochester General Hospital Birthing Center',
		'Highland Midwifery & Birth Support Collective'
	];

	const doulas = [
		{ value: '', label: 'Any Doula' },
		{ value: 'priya', label: 'Priya Raman' },
		{ value: 'bethany', label: 'Bethany Kroll' },
		{ value: 'rowan', label: 'Rowan Petrosyan' }
	];

	let value = $state('');
	let doula = $state('');
</script>

<stack-l space="var(--space-6)">
	<h1>Select</h1>

	<section>
		<h2>Default</h2>
		<Select {options} bind:value placeholder="Choose where this birth is planned to happen" />
	</section>

	<!--
		A width is the longest option's count (#1216): the 51 work states run
		to "District of Columbia", twenty characters.
	-->
	<section>
		<h2>With a width</h2>
		<Select options={['New York', 'District of Columbia']} value="District of Columbia" width={20} />
	</section>

	<section>
		<h2>A filter</h2>
		<Select options={doulas} bind:value={doula} width={20} ariaLabel="Doula" pill />
	</section>

	<section>
		<h2>Focus</h2>
		<p>Tab to any control on this page to see its focus outline.</p>
	</section>

	<section>
		<h2>Invalid</h2>
		<Select {options} value="" invalid />
	</section>

	<section>
		<h2>Disabled</h2>
		<Select {options} value="Rochester General Hospital Birthing Center" disabled />
	</section>
</stack-l>
