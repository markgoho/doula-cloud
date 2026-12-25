<script lang="ts">
	import Tabs from '#lib/components/molecules/Tabs.svelte';

	const care = ['Visits', 'On call', 'Birth Plan', 'Care Plan', 'Birth outcome', 'Kind of care'];
	const kinds = ['All', 'Care', 'Money', 'Doulas'];

	const tabsOf = (names: readonly string[], shown: string) =>
		names.map((name) => ({ href: `#${name.toLowerCase().replaceAll(' ', '-')}`, label: name, current: name === shown }));
</script>

<stack-l space="var(--space-6)">
	<h1>Tabs</h1>

	<p>
		The parts of one page, one shown at a time. Each is a link with its own address. A question a form asks is a
		<code>RadioGroup</code>, never these.
	</p>

	<section>
		<h2>A record's parts, wrapping where they run out of room</h2>
		<Tabs label="Care" tabs={tabsOf(care, 'Care Plan')} />
	</section>

	<section>
		<h2>Views of one list</h2>
		<Tabs label="Show" tabs={tabsOf(kinds, 'All')} />
	</section>
</stack-l>
