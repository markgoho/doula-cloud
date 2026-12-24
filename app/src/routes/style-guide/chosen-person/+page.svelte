<script lang="ts">
	import ChosenPerson from '#lib/components/molecules/ChosenPerson.svelte';

	function stay() {
		return;
	}
</script>

<stack-l space="var(--space-6)">
	<h1>Chosen person</h1>

	<p>A person a Drawer has settled on: the circle, the name, one line, and Change where another can be picked.</p>

	<ChosenPerson
		name="Persephone Adeyemi-Wollstonecraft-Featherstonehaugh"
		line="Postpartum, 12 weeks"
		personId="p"
		changeLabel="Change whose care"
		onChange={stay}
	/>
	<ChosenPerson name="Millie Boyd" personId="m" changeLabel="Change whose care" />
</stack-l>
