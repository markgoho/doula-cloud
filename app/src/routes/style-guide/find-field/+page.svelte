<script lang="ts">
	import FindField from '#lib/components/molecules/FindField.svelte';

	let words = $state('Priya');
	let refused = $state('');
</script>

<stack-l space="var(--space-6)">
	<h1>Find field</h1>
	<p>The box inside <code>SearchField</code>, which is a search of its own, and inside a <code>RadioGroup</code> of more than five answers.</p>

	<section>
		<h2>With something typed</h2>
		<cluster-l space="var(--space-3)">
			<FindField label="Find a Doula" value={words} onInput={(next) => (words = next)} />
		</cluster-l>
	</section>

	<section>
		<h2>When its question was refused</h2>
		<p id="find-field-error">Select who is away</p>
		<cluster-l space="var(--space-3)">
			<FindField label="Find a Client" errorId="find-field-error" value={refused} onInput={(next) => (refused = next)} />
		</cluster-l>
	</section>
</stack-l>
