<script lang="ts">
	import ChoiceFilter from '#lib/components/molecules/ChoiceFilter.svelte';

	const people = ['Renata Alvarez', 'Persephone Featherstonehaugh-Montgomery', 'Bo Ng', 'Clients', 'Joss Adeyemi', 'Lena Vasquez'].map((label) => ({ value: label, label }));
	let few = $state<string[]>(['Bo Ng']);
	let many = $state<string[]>([]);
	const hrefOf = () => '/style-guide/choice-filter';
	const severalLabel = (count: number) => `${count} people`;
</script>

<stack-l space="var(--space-6)">
	<h1>Choice filter</h1>

	<section>
		<h2>Up to five: a box each, any number on</h2>
		<cluster-l space="var(--space-2)">
			<ChoiceFilter name="few" label="Done by" choices={people.slice(0, 5)} chosen={few} everyLabel="Anyone" {severalLabel} {hrefOf} onChoose={(chosen) => (few = chosen)} />
		</cluster-l>
	</section>

	<section>
		<h2>Past five: one dropdown</h2>
		<ChoiceFilter name="many" label="Done by" choices={people} chosen={many} everyLabel="Anyone" {severalLabel} {hrefOf} onChoose={(chosen) => (many = chosen)} />
	</section>

	<section>
		<h2>Several named in the address, past five</h2>
		<ChoiceFilter name="several" label="Done by" choices={people} chosen={['Bo Ng', 'Clients']} everyLabel="Anyone" {severalLabel} {hrefOf} onChoose={() => {}} />
	</section>

	<section>
		<h2>Before the choices are read</h2>
		<ChoiceFilter name="awaited" label="Done by" choices={[]} chosen={[]} everyLabel="Anyone" {severalLabel} isAwaited {hrefOf} onChoose={() => {}} />
	</section>
</stack-l>
