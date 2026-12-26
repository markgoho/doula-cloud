<script lang="ts">
	import SearchField from '#lib/components/molecules/SearchField.svelte';

	let list = $state('');
	let invoice = $state('INV-0012');
</script>

<stack-l space="var(--space-6)">
	<h1>Search field</h1>

	<section>
		<h2>A list that narrows</h2>
		<p>The list narrows as a person types, so the magnifier is decoration.</p>
		<stack-l space="var(--space-4)">
			<SearchField label="Find a person by name" value={list} onInput={(value) => (list = value)} />
			<SearchField label="Find an Invoice by name, amount or number" value={invoice} onInput={(value) => (invoice = value)} />
		</stack-l>
	</section>
</stack-l>
