<script lang="ts">
	import ChosenCare from '#lib/components/molecules/ChosenCare.svelte';

	function stay() {
		return;
	}
</script>

<stack-l space="var(--space-6)">
	<h1>Chosen care</h1>

	<p>The piece of care a Drawer is about, once picked: the Client, the kind, and Change where another can be picked.</p>

	<ChosenCare
		care={{ engagementId: 'p', clientName: 'Persephone Adeyemi-Wollstonecraft-Featherstonehaugh', line: 'Postpartum, 12 weeks' }}
		onChange={stay}
	/>
	<ChosenCare care={{ engagementId: 'm', clientName: 'Millie Boyd', line: '' }} />
</stack-l>
