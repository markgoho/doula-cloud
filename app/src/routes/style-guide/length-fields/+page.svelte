<script lang="ts">
	import LengthFields from '#lib/components/molecules/LengthFields.svelte';
	import { LENGTH_ERROR } from '#lib/hours.js';

	let night = $state({ hours: '8', minutes: '' });
	let refused = $state({ hours: '80', minutes: '' });
</script>

<stack-l space="var(--space-6)">
	<h1>Length fields</h1>

	<section>
		<h2>Hours and minutes</h2>
		<LengthFields name="demo-length" legend="How long it lasted" parts={night} onChange={(parts) => (night = parts)} />
	</section>

	<section>
		<h2>Refused</h2>
		<LengthFields name="demo-refused" legend="How long it lasted" parts={refused} error={LENGTH_ERROR} onChange={(parts) => (refused = parts)} />
	</section>
</stack-l>
