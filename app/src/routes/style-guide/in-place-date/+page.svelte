<script lang="ts">
	import InPlaceDate from '#lib/components/molecules/InPlaceDate.svelte';

	const saves = async () => {};
</script>

<stack-l space="var(--space-6)">
	<h1>In-place date</h1>

	<section>
		<h2>A date not yet given</h2>
		<InPlaceDate label="Family decides by" blankError="Enter the day the family decides by" onSave={saves} onCancel={() => {}} />
	</section>

	<section>
		<h2>A date to change</h2>
		<InPlaceDate label="Date the family met Persephone" value="2026-08-10" onSave={saves} onCancel={() => {}} />
	</section>
</stack-l>
