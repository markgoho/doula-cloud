<script lang="ts">
	import PageHeader from '#lib/components/molecules/PageHeader.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';

	let search = $state('');
</script>

{#snippet add()}
	<Link href="#add" label="Add a Client" variant="primary" />
{/snippet}

{#snippet two()}
	<Link href="#find" label="Find or add a Client" variant="primary" />
	<Link href="#csv" label="Download CSV" variant="secondary" />
{/snippet}

{#snippet find()}
	<TextInput pill ariaLabel="Find a Client" type="search" value={search} onInput={(value) => (search = value)} />
{/snippet}

<stack-l space="var(--space-6)">
	<h1>Page header</h1>

	<p>
		The row a Staff nav page starts with: the page's heading and, beside it, the one action the
		page is for. The heading holds one action's height and sits at the row's start, so it stands
		at the same place with an action, with none, or with actions that wrap under it.
	</p>

	<section>
		<h2>With one action</h2>
		<PageHeader title="Clients" actions={add} />
	</section>

	<section>
		<h2>With an action and a search</h2>
		<p>The search is at the row's far end, and fills a row of its own where it does not fit.</p>
		<PageHeader title="Clients" actions={add} trailing={find} />
	</section>

	<section>
		<h2>With no action</h2>
		<PageHeader title="Overview" />
	</section>

	<section>
		<h2>With two actions and the longest name</h2>
		<PageHeader title="Persephone Adeyemi-Wollstonecraft" actions={two} />
	</section>
</stack-l>
