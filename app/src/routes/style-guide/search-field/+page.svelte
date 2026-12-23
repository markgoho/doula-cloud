<script lang="ts">
	import SearchField from '#lib/components/molecules/SearchField.svelte';

	let empty = $state('');
	let name = $state('Persephone Featherstonehaugh-Montgomery');
	let list = $state('');
	let invoice = $state('INV-0012');
</script>

<stack-l space="var(--space-6)">
	<h1>Search field</h1>

	<section>
		<h2>Page size</h2>
		<p>For a search the list sends when asked: the magnifier is the button, and Enter sends too.</p>
		<stack-l space="var(--space-4)">
			<SearchField label="Find a Client by name" size="page" value={empty} onInput={(value) => (empty = value)} />
			<SearchField label="Find a Client by name" size="page" value={name} onInput={(value) => (name = value)} />
		</stack-l>
	</section>

	<section>
		<h2>List size</h2>
		<p>For a list that narrows as a person types: the magnifier is decoration.</p>
		<stack-l space="var(--space-4)">
			<SearchField label="Find a person by name" value={list} onInput={(value) => (list = value)} />
			<SearchField label="Find an Invoice by name, amount or number" value={invoice} onInput={(value) => (invoice = value)} />
		</stack-l>
	</section>
</stack-l>
